import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { ConflictError, NotFoundError, UpstreamError, githubStore } from '../../functions/api/admin/_lib/github';
import { HttpError, errorResponse } from '../../functions/api/admin/_lib/http';

/**
 * Fallos del almacén (GitHub) que no son un conflicto (ADR-042): la tienda recibe un aviso en llano,
 * sin rutas, repositorio, rama, token ni nombres de variables; el detalle técnico solo va al log de Pages.
 */

const TOKEN = 'ghp_secreto';
const REPO = 'acme/raiden-web';
const BRANCH = 'admin-sandbox';
const PATH = 'src/content/products/aguila.json';
const DIR = 'src/content/products';
const env = { GITHUB_TOKEN: TOKEN, GITHUB_REPO: REPO, GITHUB_BRANCH: BRANCH };

const LOAD = 'No se han podido cargar los datos ahora mismo; inténtalo en unos minutos y, si sigue, avisa al administrador';
const SAVE = 'No se han podido guardar los cambios ahora mismo; inténtalo en unos minutos y, si sigue, avisa al administrador';
const MISSING = 'No se ha encontrado lo que buscas; recarga la página y, si sigue, avisa al administrador';

const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function respondWith(responder: () => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => responder()),
  );
}

let logSpy: MockInstance<typeof console.error>;
beforeEach(() => {
  logSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  logSpy.mockRestore();
  vi.unstubAllGlobals();
});

const logged = () => logSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');

/** Ejecuta la operación, convierte su error en respuesta y devuelve estado, cuerpo y texto crudo. */
async function failWith(op: () => Promise<unknown>) {
  const err = await op().then(
    () => {
      throw new Error('la operación debía fallar');
    },
    (e: unknown) => e,
  );
  const res = errorResponse(err);
  const raw = await res.text();
  return { err, status: res.status, raw, body: JSON.parse(raw) as Record<string, unknown> };
}

function expectShopLanguage(raw: string) {
  expect(raw).not.toContain('GITHUB_TOKEN');
  expect(raw).not.toMatch(/github/i);
  expect(raw).not.toContain(REPO);
  expect(raw).not.toContain(BRANCH);
  expect(raw).not.toContain(PATH);
  expect(raw).not.toContain(DIR);
  expect(raw).not.toContain(TOKEN);
}

describe('errorResponse con fallos del almacén', () => {
  it.each([401, 403])('token rechazado (%i) al leer → 502 en llano; el log lleva GITHUB_TOKEN y el repositorio', async (status) => {
    respondWith(() => jsonRes({ message: 'Bad credentials' }, status));
    const { err, status: code, raw, body } = await failWith(() => githubStore(env).read(PATH));
    expect(err).toBeInstanceOf(UpstreamError);
    expect(code).toBe(502);
    expect(body).toEqual({ code: 'upstream', error: LOAD });
    expectShopLanguage(raw);
    expect(logged()).toContain('GITHUB_TOKEN');
    expect(logged()).toContain(REPO);
    expect(logged()).not.toContain(TOKEN);
  });

  it('error de GitHub al guardar → 502 "no se han podido guardar"; el log lleva la ruta y la respuesta de GitHub', async () => {
    respondWith(() => jsonRes({ message: 'Server Error' }, 500));
    const { status, raw, body } = await failWith(() => githubStore(env).write(PATH, '{}\n', 'chore(catalog): x', 'sha-1'));
    expect(status).toBe(502);
    expect(body).toEqual({ code: 'upstream', error: SAVE });
    expectShopLanguage(raw);
    expect(logged()).toContain(PATH);
    expect(logged()).toContain('Server Error');
  });

  it('error de GitHub al borrar → mensaje de guardado', async () => {
    respondWith(() => jsonRes({ message: 'Server Error' }, 503));
    const { body, raw } = await failWith(() => githubStore(env).remove(PATH, 'chore(catalog): borrar x', 'sha-1'));
    expect(body).toEqual({ code: 'upstream', error: SAVE });
    expectShopLanguage(raw);
  });

  it('sin conexión con GitHub → 502 en llano; el log lleva el error de red', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('ECONNRESET');
      }),
    );
    const { status, raw, body } = await failWith(() => githubStore(env).write(PATH, '{}\n', 'm'));
    expect(status).toBe(502);
    expect(body).toEqual({ code: 'upstream', error: SAVE });
    expectShopLanguage(raw);
    expect(logged()).toContain('ECONNRESET');
  });

  it('respuestas raras de GitHub (no es un fichero, sin sha) → 502 en llano', async () => {
    respondWith(() => jsonRes([{ type: 'file', name: 'a.json', path: `${DIR}/a.json`, sha: 's' }]));
    const read = await failWith(() => githubStore(env).read(PATH));
    expect(read.body).toEqual({ code: 'upstream', error: LOAD });
    expectShopLanguage(read.raw);

    respondWith(() => jsonRes({ type: 'file', name: 'aguila.json', path: PATH, sha: 's' }));
    const list = await failWith(() => githubStore(env).list(DIR));
    expect(list.body).toEqual({ code: 'upstream', error: LOAD });
    expectShopLanguage(list.raw);

    respondWith(() => jsonRes({ content: null, commit: { sha: 'c' } }));
    const write = await failWith(() => githubStore(env).write(PATH, '{}\n', 'm'));
    expect(write.body).toEqual({ code: 'upstream', error: SAVE });
    expectShopLanguage(write.raw);
    expect(logged()).toContain(PATH);
  });

  it('404 del almacén al listar o borrar → 404 en llano; el log lleva la ruta y la rama', async () => {
    respondWith(() => jsonRes({ message: 'Not Found' }, 404));
    const list = await failWith(() => githubStore(env).list(DIR));
    expect(list.err).toBeInstanceOf(NotFoundError);
    expect(list.status).toBe(404);
    expect(list.body).toEqual({ code: 'not_found', error: MISSING });
    expectShopLanguage(list.raw);
    expect(logged()).toContain(DIR);
    expect(logged()).toContain(BRANCH);

    const remove = await failWith(() => githubStore(env).remove(PATH, 'm', 'sha-1'));
    expect(remove.status).toBe(404);
    expect(remove.body).toEqual({ code: 'not_found', error: MISSING });
    expectShopLanguage(remove.raw);
    expect(logged()).toContain(PATH);
  });

  it('el código sigue siendo el del contrato: uploads y los _lib distinguen not_found y conflict por code', async () => {
    respondWith(() => jsonRes({ message: 'Not Found' }, 404));
    const notFound = await githubStore(env).list(DIR).catch((e: unknown) => e);
    expect(notFound).toBeInstanceOf(HttpError);
    expect(notFound).toMatchObject({ code: 'not_found', status: 404 });

    respondWith(() => jsonRes({ message: 'sha does not match' }, 422));
    const stale = await githubStore(env).write(PATH, '{}\n', 'm', 'sha-viejo').catch((e: unknown) => e);
    expect(stale).toBeInstanceOf(ConflictError);
    expect(stale).toMatchObject({ code: 'conflict', status: 409 });
  });

  it('un 409 traducido por los _lib conserva su estado y su mensaje', async () => {
    const res = errorResponse(new HttpError('conflict', 'La ficha cambió desde que la cargaste: recarga e inténtalo de nuevo'));
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({ code: 'conflict', error: 'La ficha cambió desde que la cargaste: recarga e inténtalo de nuevo' });
    expect(logSpy).not.toHaveBeenCalled();
  });
});
