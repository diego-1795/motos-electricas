import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { AdminUser } from '../../src/domain/admin';
import { blogPath, deletePost, getPost, listPosts, putPost, serializePost } from '../../functions/api/admin/_lib/blog';
import { DIRS, deleteEntry, getCatalog, patchEntry, putEntry } from '../../functions/api/admin/_lib/handlers';
import { authenticate } from '../../functions/api/admin/_lib/access';
import { requireKv, requireSecret } from '../../functions/api/admin/_lib/auth';
import { ConflictError, STORE_CONFLICT, githubStore } from '../../functions/api/admin/_lib/github';
import { errorResponse } from '../../functions/api/admin/_lib/http';
import { patchSettings } from '../../functions/api/admin/_lib/settings';
import { makePart, makeProduct, variant } from './fixtures';
import { memoryStore, type MemoryStore } from './memoryStore';

/**
 * Avisos de catálogo y blog en lenguaje de tienda (ADR-042): sin rutas de fichero, "repositorio", git,
 * frontmatter ni sha. El detalle técnico de lo que hay que corregir va al log de Pages.
 */

const admin: AdminUser = { username: 'admin', role: 'admin', admins: ['admin'], editors: ['william'], localMode: true, branch: 'main' };
const editor: AdminUser = { ...admin, username: 'william', role: 'editor' };

const P = (slug: string) => `${DIRS.products}/${slug}.json`;
const R = (slug: string) => `${DIRS.repuestos}/${slug}.json`;
const aguila = makeProduct({ slug: 'aguila-test', name: 'Águila Test', variants: [variant({ isDefault: true })] });
const motor = makePart({ slug: 'motor-test', name: 'Motor de prueba', compatibleWith: [] });
const post = serializePost(
  { title: 'Cómo cuidar la batería', description: 'Guía práctica.', category: 'baterias', publishedAt: '2026-10-27T08:00:00.000Z', author: 'Equipo Raiden', relatedProducts: [] },
  'Carga después de cada uso.',
);

const FICHA_NO_ENCONTRADA = 'No se ha encontrado esta ficha: puede que la hayan borrado. Recarga la página';
const FICHA_ROTA = 'Hay una ficha del catálogo guardada con datos que el panel no entiende; avisa al administrador';
const FICHA_CAMBIADA = 'Esta ficha cambió desde que la cargaste: recarga e inténtalo de nuevo';
const FICHA_YA_EXISTE = 'Ya hay una ficha con esa dirección: elige otra';
const ARTICULO_CAMBIADO = 'Otra persona cambió este artículo mientras tanto: recarga la página e inténtalo de nuevo';
const ARTICULO_NO_ENCONTRADO = 'No se ha encontrado este artículo: puede que lo hayan borrado. Recarga la página';

let store: MemoryStore;
let logSpy: MockInstance<typeof console.error>;
beforeEach(() => {
  store = memoryStore({ [P('aguila-test')]: aguila, [R('motor-test')]: motor, [blogPath('bateria')]: post });
  logSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => logSpy.mockRestore());

const asAdmin = () => ({ store, user: admin });
const asEditor = () => ({ store, user: editor });
const logged = () => logSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');

/** La operación debe fallar; devuelve estado y cuerpo de la respuesta que ve el panel. */
async function respuesta(p: Promise<unknown>) {
  const err = await p.then(
    () => {
      throw new Error('la operación debía fallar');
    },
    (e: unknown) => e,
  );
  const res = errorResponse(err);
  const raw = await res.text();
  expect(raw).not.toContain('src/');
  expect(raw).not.toMatch(/\.(json|md)\b/);
  expect(raw).not.toMatch(/repositorio|frontmatter|github|\bgit\b|\bsha\b|JSON/i);
  return { status: res.status, body: JSON.parse(raw) as Record<string, unknown> };
}

describe('catálogo', () => {
  it('una ficha guardada con JSON roto → 502 en llano; el log señala el fichero', async () => {
    store.files.set(P('rota'), { path: P('rota'), sha: 'sha-r', content: '{ "slug": ' });
    const r = await respuesta(getCatalog(asEditor()));
    expect(r).toEqual({ status: 502, body: { code: 'upstream', error: FICHA_ROTA } });
    expect(logged()).toContain(P('rota'));
  });

  it('ficha que ya no existe al cambiarla, guardarla o borrarla → 404 en llano; el log lleva la ruta', async () => {
    expect(await respuesta(patchEntry(asEditor(), 'products', 'no-existe', { sha: 'x', hidden: true }))).toEqual({ status: 404, body: { code: 'not_found', error: FICHA_NO_ENCONTRADA } });
    expect(logged()).toContain(P('no-existe'));
    expect(await respuesta(putEntry(asAdmin(), 'products', 'fantasma', { sha: 'x', data: { ...aguila, slug: 'fantasma' } }))).toEqual({ status: 404, body: { code: 'not_found', error: FICHA_NO_ENCONTRADA } });
    expect(logged()).toContain(P('fantasma'));
    expect(await respuesta(deleteEntry(asAdmin(), 'repuestos', 'no-existe', { sha: 'x' }))).toEqual({ status: 404, body: { code: 'not_found', error: FICHA_NO_ENCONTRADA } });
    expect(logged()).toContain(R('no-existe'));
  });

  it('ficha cambiada por otra persona → 409 sin la ruta del fichero', async () => {
    expect(await respuesta(patchEntry(asEditor(), 'products', 'aguila-test', { sha: 'viejo', hidden: true }))).toEqual({ status: 409, body: { code: 'conflict', error: FICHA_CAMBIADA } });
    expect(await respuesta(putEntry(asAdmin(), 'products', 'aguila-test', { sha: 'viejo', data: aguila }))).toEqual({ status: 409, body: { code: 'conflict', error: FICHA_CAMBIADA } });
    expect(await respuesta(deleteEntry(asAdmin(), 'repuestos', 'motor-test', { sha: 'viejo' }))).toEqual({ status: 409, body: { code: 'conflict', error: FICHA_CAMBIADA } });
  });

  it('crear una ficha con una dirección ya usada → 409 sin ruta ni sha', async () => {
    expect(await respuesta(putEntry(asAdmin(), 'products', 'aguila-test', { data: aguila }))).toEqual({ status: 409, body: { code: 'conflict', error: FICHA_YA_EXISTE } });
  });
});

describe('guardar sin la versión del fichero (sha)', () => {
  const FALTAN_DATOS = { status: 400, body: { code: 'bad_request', error: 'Faltan datos para guardar: recarga la página e inténtalo de nuevo' } };
  const fmData = { title: 'Otro', description: 'x', category: 'baterias', publishedAt: '2026-10-27T08:00:00.000Z', author: 'Equipo Raiden', relatedProducts: [] };

  it.each([
    ['cambiar una ficha sin sha', () => patchEntry(asEditor(), 'products', 'aguila-test', { hidden: true })],
    ['guardar una ficha con sha vacío', () => putEntry(asAdmin(), 'products', 'aguila-test', { sha: '  ', data: aguila })],
    ['borrar una ficha sin sha', () => deleteEntry(asAdmin(), 'repuestos', 'motor-test', {})],
    ['guardar un artículo con sha que no es texto', () => putPost(asEditor(), 'bateria', { sha: 5, frontmatter: fmData, body: 'Texto.' })],
    ['borrar un artículo sin sha', () => deletePost(asEditor(), 'bateria', {})],
    ['cambiar redes y WhatsApp sin sha', () => patchSettings(asEditor(), { instagram: 'https://www.instagram.com/raiden.peru/' })],
  ])('%s → 400 en llano; el detalle, al log', async (_caso, fn) => {
    expect(await respuesta(fn())).toEqual(FALTAN_DATOS);
    expect(logged()).toMatch(/\bsha\b/);
  });
});

describe('configuración incompleta del panel', () => {
  const CONFIG = 'Falta parte de la configuración del panel; avisa al administrador';
  const conVariables = async (fn: () => unknown) => {
    let err: unknown;
    try {
      await fn();
    } catch (e) {
      err = e;
    }
    const res = errorResponse(err);
    const raw = await res.text();
    expect(raw).not.toMatch(/GITHUB_TOKEN|ADMIN_KV|SESSION_SECRET|binding|ADR-|github|repositorio/i);
    return { status: res.status, body: JSON.parse(raw) as Record<string, unknown> };
  };

  it.each([
    ['falta GITHUB_TOKEN', () => githubStore({}), 'GITHUB_TOKEN'],
    ['falta ADMIN_KV', () => requireKv({}), 'ADMIN_KV'],
    ['falta SESSION_SECRET', () => requireSecret({}), 'SESSION_SECRET'],
    ['login sin configurar', () => authenticate(new Request('https://raiden.pages.dev/api/admin/me'), {}), 'SESSION_SECRET'],
  ])('%s → 500 config en llano; la variable que falta, al log', async (_caso, fn, variable) => {
    expect(await conVariables(fn)).toEqual({ status: 500, body: { code: 'config', error: CONFIG } });
    expect(logged()).toContain(variable);
  });
});

describe('blog', () => {
  it('ADR-043: un conflicto del almacén al crear, editar o borrar (carrera) llega en llano: sin ruta, GitHub ni sha; el detalle, al log', async () => {
    const fmData = { title: 'Nuevo', description: 'x', category: 'baterias', publishedAt: '2026-10-27T08:00:00.000Z', author: 'Equipo Raiden', relatedProducts: [] };
    const conflictWith = (path: string) => () => {
      throw new ConflictError(`Conflicto en GitHub para ${path}: sha does not match`);
    };
    store.write = conflictWith(blogPath('nuevo'));
    expect(await respuesta(putPost(asEditor(), 'nuevo', { frontmatter: fmData, body: 'Texto.' }))).toEqual({ status: 409, body: { code: 'conflict', error: 'Ya hay un artículo con ese título: cámbialo un poco' } });
    expect((await respuesta(putPost(asAdmin(), 'nuevo', { frontmatter: fmData, body: 'Texto.' }))).body.error).toBe('Ya existe un artículo con la dirección /blog/nuevo: elige otra');
    expect(logged()).toContain(blogPath('nuevo'));
    const actual = await getPost(asEditor(), 'bateria');
    store.write = conflictWith(blogPath('bateria'));
    expect(await respuesta(putPost(asEditor(), 'bateria', { sha: actual.sha, frontmatter: actual.frontmatter, body: 'Otro texto.' }))).toEqual({ status: 409, body: { code: 'conflict', error: ARTICULO_CAMBIADO } });
    store.remove = conflictWith(blogPath('bateria'));
    expect(await respuesta(deletePost(asEditor(), 'bateria', { sha: actual.sha }))).toEqual({ status: 409, body: { code: 'conflict', error: ARTICULO_CAMBIADO } });
  });

  it('ADR-043: el conflicto del almacén, sin traducir por un _lib, también sale en llano', async () => {
    expect(await respuesta(Promise.reject(new ConflictError('Conflicto en GitHub para src/content/blog/x.md: sha does not match')))).toEqual({ status: 409, body: { code: 'conflict', error: STORE_CONFLICT } });
    expect(logged()).toContain('src/content/blog/x.md');
  });

  it('ADR-043: la dirección ya usada (sin carrera) se dice según el rol', async () => {
    const fmData = { title: 'Otra', description: 'x', category: 'baterias', publishedAt: '2026-10-27T08:00:00.000Z', author: 'Equipo Raiden', relatedProducts: [] };
    expect((await respuesta(putPost(asEditor(), 'bateria', { frontmatter: fmData, body: 'Texto.' }))).body.error).toBe('Ya hay un artículo con ese título: cámbialo un poco');
  });

  it('artículo que ya no existe al abrirlo, guardarlo o borrarlo → 404 en llano; el log lleva la ruta', async () => {
    expect(await respuesta(getPost(asEditor(), 'no-existe'))).toEqual({ status: 404, body: { code: 'not_found', error: ARTICULO_NO_ENCONTRADO } });
    expect(logged()).toContain(blogPath('no-existe'));
    const fmData = { title: 'Otro', description: 'x', category: 'baterias', publishedAt: '2026-10-27T08:00:00.000Z', author: 'Equipo Raiden', relatedProducts: [] };
    expect(await respuesta(putPost(asEditor(), 'fantasma', { sha: 'x', frontmatter: fmData, body: 'Texto.' }))).toEqual({ status: 404, body: { code: 'not_found', error: ARTICULO_NO_ENCONTRADO } });
    expect(logged()).toContain(blogPath('fantasma'));
    expect(await respuesta(deletePost(asEditor(), 'no-existe', { sha: 'x' }))).toEqual({ status: 404, body: { code: 'not_found', error: ARTICULO_NO_ENCONTRADO } });
  });

  it('artículo guardado que el panel no entiende → 502 con su dirección pública; el log lleva fichero y motivo', async () => {
    store.files.set(blogPath('yaml'), { path: blogPath('yaml'), sha: 'sha-y', content: '---\ntitle: |\n  multi\n---\ncuerpo' });
    const yaml = await respuesta(getPost(asEditor(), 'yaml'));
    expect(yaml).toEqual({ status: 502, body: { code: 'upstream', error: 'El artículo /blog/yaml tiene un problema y el panel no puede abrirlo; avisa al administrador' } });
    expect(logged()).toContain(blogPath('yaml'));
    expect(logged()).toMatch(/frontmatter/);
    expect((await respuesta(listPosts(asEditor()))).status).toBe(502);
  });

  it('artículo guardado que no pasa el esquema → 502 con su dirección pública y los motivos en llano', async () => {
    store.files.set(blogPath('roto'), { path: blogPath('roto'), sha: 'sha-x', content: '---\ntitle: "x"\n---\ncuerpo' });
    const r = await respuesta(getPost(asEditor(), 'roto'));
    expect(r.status).toBe(502);
    expect(r.body.code).toBe('upstream');
    expect(r.body.error).toBe('El artículo /blog/roto tiene un problema y el panel no puede abrirlo; avisa al administrador');
    // ADR-043: los motivos solo viajan para el administrador
    expect(r.body.details).toBeUndefined();
    const forAdmin = await respuesta(getPost(asAdmin(), 'roto'));
    expect(Array.isArray(forAdmin.body.details) && forAdmin.body.details.length).toBeTruthy();
    expect(logged()).toContain(blogPath('roto'));
  });
});
