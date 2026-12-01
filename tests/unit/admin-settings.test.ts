import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { AdminUser } from '../../src/domain/admin';
import { parseContactSettings, phoneDisplay } from '../../src/domain/contactSettings';
import { serializeJson } from '../../functions/api/admin/_lib/github';
import { HttpError } from '../../functions/api/admin/_lib/http';
import { DATA_PLAIN } from '../../functions/api/admin/_lib/handlers';
import type { Env } from '../../functions/api/admin/_lib/env';
import { SETTINGS_PATH, getSettings, patchSettings } from '../../functions/api/admin/_lib/settings';
import { onRequestGet, onRequestPatch } from '../../functions/api/admin/settings';
import { onRequest as middleware } from '../../functions/api/admin/_middleware';
import { memoryStore, type MemoryStore } from './memoryStore';
import { memoryKv } from './memoryKv';

/** GET/PATCH /api/admin/settings: redes, número y mensajes de WhatsApp (ADR-041) */

const contactText = readFileSync('src/content/settings/contact.json', 'utf8');
const contact = JSON.parse(contactText);
const admin: AdminUser = { username: 'admin', role: 'admin', admins: ['admin'], editors: ['william'], localMode: true, branch: 'main' };
const editor: AdminUser = { ...admin, username: 'william', role: 'editor' };
const OTHER_NUMBER = '51911111111';
/** El número guardado se lee de contact.json: el real no se repite como literal en tests/ */
const NUMBER: string = contact.whatsappNumber;
const STALE = 'Las redes y los mensajes de WhatsApp cambiaron desde que los cargaste: recarga e inténtalo de nuevo';
const BROKEN = 'Los datos de redes y WhatsApp guardados no son válidos; avisa al administrador';
let store: MemoryStore;
const fails = async (p: Promise<unknown>): Promise<HttpError> => {
  const e = await p.then(() => null).catch((err: unknown) => err);
  expect(e).toBeInstanceOf(HttpError);
  return e as HttpError;
};

beforeEach(() => {
  // El texto tal cual está en el repo (no re-serializado), como lo devolvería GitHub
  store = memoryStore({ [SETTINGS_PATH]: contactText });
});

describe('settings (ADR-041)', () => {
  it('GET devuelve datos, sha y ruta a los dos roles', async () => {
    expect(await getSettings({ store, user: editor })).toEqual({ data: contact, sha: 'sha-1', path: SETTINGS_PATH });
    expect(await getSettings({ store, user: admin })).toEqual({ data: contact, sha: 'sha-1', path: SETTINGS_PATH });
  });

  it('el editor cambia una red: commit "chore(settings): actualizar redes y WhatsApp por william" con la lista de cambios', async () => {
    const r = await patchSettings({ store, user: editor }, { sha: 'sha-1', social: { tiktok: 'https://www.tiktok.com/@otra' } });
    expect(r.commit?.message).toBe('chore(settings): actualizar redes y WhatsApp por william\n\nredes: TikTok');
    expect(r.data.social.tiktok).toBe('https://www.tiktok.com/@otra');
    expect(r.sha).toBe(store.files.get(SETTINGS_PATH)!.sha);
    expect(r.path).toBe(SETTINGS_PATH);
    expect(store.writes).toHaveLength(1);
    expect(store.writes[0]!.sha).toBe('sha-1');
    // Solo cambia esa línea: el resto del fichero queda byte a byte igual
    expect(store.writes[0]!.content).toBe(contactText.replace(`"tiktok": ${JSON.stringify(contact.social.tiktok)}`, `"tiktok": "https://www.tiktok.com/@otra"`));
  });

  it('la lista de cambios nombra redes, mensajes y número', async () => {
    const r = await patchSettings(
      { store, user: admin },
      { sha: 'sha-1', social: { youtube: 'https://www.youtube.com/@prueba.panel' }, messages: { orderGreeting: 'Pedido de prueba del panel:' }, whatsappNumber: OTHER_NUMBER },
    );
    expect(r.commit?.message).toBe(
      `chore(settings): actualizar redes y WhatsApp por admin\n\nredes: YouTube\nmensajes: Pedido: saludo\nnúmero de WhatsApp: ${phoneDisplay(NUMBER)} → +51 911 111 111`,
    );
  });

  it('el editor no puede cambiar el número: 403 y nada escrito', async () => {
    const e = await fails(patchSettings({ store, user: editor }, { sha: 'sha-1', whatsappNumber: OTHER_NUMBER }));
    expect(e.code).toBe('forbidden');
    expect(e.status).toBe(403);
    expect(e.message).toBe('El número de WhatsApp solo lo cambia el administrador');
    expect(store.writes).toHaveLength(0);
  });

  it('el editor que manda el número junto con un cambio de red: la petición entera da 403 y no escribe nada', async () => {
    const e = await fails(patchSettings({ store, user: editor }, { sha: 'sha-1', social: { tiktok: 'https://www.tiktok.com/@otra' }, whatsappNumber: OTHER_NUMBER }));
    expect(e.status).toBe(403);
    expect(store.writes).toHaveLength(0);
    expect(store.files.get(SETTINGS_PATH)!.content).toBe(contactText);
  });

  it('el editor que manda el mismo número que ya hay no es un error', async () => {
    const r = await patchSettings({ store, user: editor }, { sha: 'sha-1', social: { tiktok: 'https://www.tiktok.com/@otra' }, whatsappNumber: NUMBER });
    expect(r.commit?.message).toBe('chore(settings): actualizar redes y WhatsApp por william\n\nredes: TikTok');
  });

  it('el admin sí; sha antiguo → 409; datos inválidos → 422; sin cambios → sin commit', async () => {
    const r = await patchSettings({ store, user: admin }, { sha: 'sha-1', whatsappNumber: OTHER_NUMBER });
    expect(r.commit).not.toBeNull();
    expect(r.data.whatsappNumber).toBe(OTHER_NUMBER);
    const stale = await fails(patchSettings({ store, user: admin }, { sha: 'sha-1', messages: { general: 'x' } }));
    expect(stale.code).toBe('conflict');
    expect(stale.status).toBe(409);
    expect(stale.message).toBe(STALE);
    const invalid = await fails(patchSettings({ store, user: admin }, { sha: r.sha, messages: { general: 'Hola 👋' } }));
    expect(invalid.code).toBe('validation');
    expect(invalid.status).toBe(422);
    expect(invalid.details).toEqual(['Asesoría general: quita «👋» porque algunos clientes no lo verían bien']);
    const writes = store.writes.length;
    const same = await patchSettings({ store, user: admin }, { sha: r.sha, messages: { general: r.data.messages.general } });
    expect(same.commit).toBeNull();
    expect(same.sha).toBe(r.sha);
    expect(store.writes).toHaveLength(writes);
  });

  it('datos inválidos → 422 con el campo en llano y nada escrito', async () => {
    const e = await fails(patchSettings({ store, user: editor }, { sha: 'sha-1', social: { instagram: 'https://evil.example/raiden' }, messages: { inquiry: 'Hola, sin modelo' } }));
    expect(e.status).toBe(422);
    expect(e.details).toEqual(['Instagram: pon el enlace completo del perfil (https://www.instagram.com/…)', 'Consulta de un modelo: tiene que llevar {modelo} una vez']);
    expect(store.writes).toHaveLength(0);
  });

  it('sin sha o cuerpo que no es objeto → 400', async () => {
    expect((await fails(patchSettings({ store, user: admin }, { social: {} }))).status).toBe(400);
    expect((await fails(patchSettings({ store, user: admin }, []))).status).toBe(400);
    expect((await fails(patchSettings({ store, user: admin }, null))).status).toBe(400);
    expect(store.writes).toHaveLength(0);
  });

  it('claves desconocidas o __proto__ en el cuerpo → 422 sin escribir ni contaminar prototipos', async () => {
    for (const raw of [
      '{"sha":"sha-1","raro":1}',
      '{"sha":"sha-1","__proto__":{"whatsappNumber":"51911111111"}}',
      '{"sha":"sha-1","social":{"__proto__":{"tiktok":"https://www.tiktok.com/@otra"}}}',
      '{"sha":"sha-1","messages":{"__proto__":{"general":"Hola"},"constructor":"x"}}',
      '{"sha":"sha-1","social":{"myspace":"https://myspace.com/x"}}',
    ]) {
      const e = await fails(patchSettings({ store, user: editor }, JSON.parse(raw)));
      expect(e.status, raw).toBe(422);
      expect(e.details?.length, raw).toBeGreaterThan(0);
    }
    expect(store.writes).toHaveLength(0);
    expect(({} as Record<string, unknown>).whatsappNumber).toBeUndefined();
    expect(({} as Record<string, unknown>).tiktok).toBeUndefined();
  });

  it('número con tipo raro (número o null) → 422 con el detalle del número (no 403) y nada escrito', async () => {
    for (const whatsappNumber of [51911111111, null]) {
      const e = await fails(patchSettings({ store, user: editor }, { sha: 'sha-1', whatsappNumber }));
      expect(e.status, String(whatsappNumber)).toBe(422);
      expect(e.details).toEqual(['Número de WhatsApp: tiene que ser texto']);
    }
    expect(store.writes).toHaveLength(0);
  });

  it('el editor con el número guardado escrito de otra forma ("+51…", con espacio final) → 403 y nada escrito', async () => {
    for (const whatsappNumber of [`+${NUMBER}`, `${NUMBER} `]) {
      const e = await fails(patchSettings({ store, user: editor }, { sha: 'sha-1', social: { tiktok: 'https://www.tiktok.com/@otra' }, whatsappNumber }));
      expect(e.status, whatsappNumber).toBe(403);
    }
    expect(store.writes).toHaveLength(0);
  });

  it('carrera: otro guardado entre la lectura y la escritura → 409 con el mensaje de tienda y nada escrito', async () => {
    const read = store.read.bind(store);
    store.read = async (path) => {
      const file = await read(path);
      if (file) store.files.set(path, { ...file, sha: 'sha-otro' });
      return file;
    };
    const e = await fails(patchSettings({ store, user: admin }, { sha: 'sha-1', social: { tiktok: 'https://www.tiktok.com/@otra' } }));
    expect(e.status).toBe(409);
    expect(e.message).toBe(STALE);
    expect(store.writes).toHaveLength(0);
  });

  it('claves duplicadas en el cuerpo: se queda la última; si cambia el número, el editor recibe 403', async () => {
    const body = (first: string, last: string) =>
      JSON.parse(`{"sha":"sha-1","whatsappNumber":"${first}","social":{"tiktok":"https://www.tiktok.com/@otra"},"whatsappNumber":"${last}"}`);
    const e = await fails(patchSettings({ store, user: editor }, body(NUMBER, OTHER_NUMBER)));
    expect(e.status).toBe(403);
    expect(store.writes).toHaveLength(0);
    const r = await patchSettings({ store, user: editor }, body(OTHER_NUMBER, NUMBER));
    expect(r.data.whatsappNumber).toBe(NUMBER);
    expect(r.commit?.message).toBe('chore(settings): actualizar redes y WhatsApp por william\n\nredes: TikTok');
  });

  it('guardar el contact.json real sin cambios da exactamente el mismo texto (sin diffs espurios)', () => {
    const parsed = parseContactSettings(contact);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(serializeJson(parsed.value)).toBe(contactText);
    expect(contactText.endsWith('}\n')).toBe(true);
  });

  it('el JSON del repo roto o inválido → error claro (502) en GET y PATCH, sin escribir', async () => {
    const broken = memoryStore({ [SETTINGS_PATH]: '{ "social": ' });
    const e = await fails(getSettings({ store: broken, user: admin }));
    expect(e.status).toBe(502);
    expect(e.message).toBe(BROKEN);
    expect(e.message).not.toMatch(/src\/|git/i);
    expect((await fails(patchSettings({ store: broken, user: admin }, { sha: 'sha-1', social: {} }))).status).toBe(502);
    expect(broken.writes).toHaveLength(0);

    const invalid = memoryStore({ [SETTINGS_PATH]: { ...contact, whatsappNumber: '123' } });
    const v = await fails(getSettings({ store: invalid, user: admin }));
    expect(v.status).toBe(502);
    expect(v.message).toBe(BROKEN);
    expect(v.details).toEqual(['Número de WhatsApp: 51 seguido de un celular de 9 cifras que empieza por 9, sin espacios ni "+"']);
  });

  it('ADR-043: el editor no recibe motivos técnicos: los de forma van en uno llano y los del fichero guardado no viajan', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const shape = await fails(patchSettings({ store, user: editor }, { sha: 'sha-1', raro: 1 }));
    expect(shape.details).toEqual([DATA_PLAIN]);
    expect((await fails(patchSettings({ store, user: admin }, { sha: 'sha-1', raro: 1 }))).details).toEqual(['campo no permitido en PATCH: raro']);
    const invalid = memoryStore({ [SETTINGS_PATH]: { ...contact, whatsappNumber: '123' } });
    const v = await fails(getSettings({ store: invalid, user: editor }));
    expect(v.message).toBe(BROKEN);
    expect(v.details).toBeUndefined();
    spy.mockRestore();
  });

  it('sin el fichero → 404', async () => {
    const empty = memoryStore({});
    const e = await fails(getSettings({ store: empty, user: admin }));
    expect(e.status).toBe(404);
    expect(e.message).not.toMatch(/src\/|git/i);
  });
});

describe('rutas /api/admin/settings', () => {
  type Ctx = Parameters<typeof onRequestPatch>[0];
  const ctx = (request: Request, user: AdminUser, env: Env = {}) =>
    ({ request, env, data: { user }, params: {}, functionPath: '', waitUntil: () => {}, passThroughOnException: () => {}, next: async () => new Response() }) as unknown as Ctx;
  const URL_ = 'https://raiden.test/api/admin/settings';

  it('PATCH sin Content-Type JSON → 415 y cuerpo no JSON → 400, sin tocar GitHub; sin GITHUB_TOKEN → 500 de configuración', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const plain = new Request(URL_, { method: 'PATCH', body: '{"sha":"a"}', headers: { 'Content-Type': 'text/plain' } });
    expect((await onRequestPatch(ctx(plain, editor, { GITHUB_TOKEN: 't' }))).status).toBe(415);
    const bad = new Request(URL_, { method: 'PATCH', body: 'no-json', headers: { 'Content-Type': 'application/json' } });
    expect((await onRequestPatch(ctx(bad, editor, { GITHUB_TOKEN: 't' }))).status).toBe(400);
    const ok = new Request(URL_, { method: 'PATCH', body: '{"sha":"a"}', headers: { 'Content-Type': 'application/json' } });
    const res = await onRequestPatch(ctx(ok, editor, {}));
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toMatchObject({ code: 'config' });
    const get = await onRequestGet(ctx(new Request(URL_), editor, {}) as unknown as Parameters<typeof onRequestGet>[0]);
    expect(get.status).toBe(500);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('el middleware de /api/admin cubre /settings: sin sesión → 401 y PATCH de otro origen → 403, sin llegar a la ruta', async () => {
    type MwCtx = Parameters<typeof middleware>[0];
    const env: Env = { ADMIN_KV: memoryKv() as unknown as Env['ADMIN_KV'], SESSION_SECRET: 's'.repeat(40), ADMIN_USERS: 'admin', EDITOR_USERS: 'william' };
    const run = (request: Request) => {
      const next = vi.fn(async () => new Response('ok'));
      const context = { request, env, data: {}, params: {}, functionPath: '/api/admin/settings', waitUntil: () => {}, passThroughOnException: () => {}, next } as unknown as MwCtx;
      return { next, response: middleware(context) };
    };
    const get = run(new Request(URL_));
    expect((await get.response).status).toBe(401);
    expect(get.next).not.toHaveBeenCalled();
    const cross = run(new Request(URL_, { method: 'PATCH', body: '{}', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' } }));
    expect((await cross.response).status).toBe(403);
    expect(cross.next).not.toHaveBeenCalled();
  });
});
