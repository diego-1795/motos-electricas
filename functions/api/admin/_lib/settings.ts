import type { SettingsEntry, SettingsPatch, SettingsWriteResult } from '../../../../src/domain/admin';
import { canPerform, commitMessage } from '../../../../src/domain/adminPolicy';
import { applySettingsPatch, contactFieldErrors, parseContactSettings } from '../../../../src/domain/contactSettings';
import { serializeJson } from './github';
import { plainDetails, type HandlerContext } from './handlers';
import { HttpError, badRequest, badVersion, conflict, forbidden, isPlainObject, notFound, upstream, validation } from './http';

/**
 * Redes sociales, número y mensajes de WhatsApp (ADR-041). Admin y editor; el número solo el admin
 * (lo decide applySettingsPatch → 403). Las reglas están en src/domain/contactSettings.ts: aquí solo
 * lectura, control de concurrencia por sha y escritura con el formato del repo (serializeJson).
 */

export const SETTINGS_PATH = 'src/content/settings/contact.json';

// Mensajes en lenguaje de tienda (ADR-026): sin rutas ni git; lo técnico va al log de Pages
const STALE = 'Las redes y los mensajes de WhatsApp cambiaron desde que los cargaste: recarga e inténtalo de nuevo';
const BROKEN = 'Los datos de redes y WhatsApp guardados no son válidos; avisa al administrador';

/** Fichero del repo validado. JSON roto o datos inválidos → 502 (se corrige por git; la ruta y el motivo, al log). */
export async function getSettings(ctx: HandlerContext): Promise<SettingsEntry> {
  if (!canPerform(ctx.user.role, 'settings')) throw forbidden();
  const file = await ctx.store.read(SETTINGS_PATH);
  if (!file) {
    console.error(`[admin] no existe ${SETTINGS_PATH} en el repositorio`);
    throw notFound('No se encontraron los datos de redes y WhatsApp; avisa al administrador');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(file.content);
  } catch {
    console.error(`[admin] ${SETTINGS_PATH} no es JSON válido`);
    throw upstream(BROKEN);
  }
  const parsed = parseContactSettings(raw);
  if (!parsed.ok) {
    console.error(`[admin] ${SETTINGS_PATH} no pasa la validación:`, parsed.errors.join('; '));
    // Los motivos solo para el administrador (ADR-043)
    throw upstream(BROKEN, ctx.user.role === 'admin' ? parsed.errors : undefined);
  }
  return { data: parsed.value, sha: file.sha, path: file.path };
}

/** PATCH: sha antiguo → 409; editor que cambia el número → 403; datos inválidos → 422; sin cambios → sin commit. */
export async function patchSettings(ctx: HandlerContext, body: unknown): Promise<SettingsWriteResult> {
  if (!canPerform(ctx.user.role, 'settings')) throw forbidden();
  if (!isPlainObject(body)) throw badRequest('El cuerpo debe ser un objeto');
  if (typeof body.sha !== 'string' || !body.sha.trim()) throw badVersion('Falta el sha actual del fichero en el cuerpo');
  const current = await getSettings(ctx);
  if (body.sha !== current.sha) throw conflict(STALE);
  const r = applySettingsPatch(current.data, body as unknown as SettingsPatch, ctx.user.role);
  // ADR-043: al editor solo le llegan los motivos de un campo de la pestaña ("Facebook: pon el enlace…"); los de forma, en uno llano
  const plain = r.ok ? [] : r.errors.filter((e) => Object.keys(contactFieldErrors([e])).length > 0);
  if (!r.ok) throw r.forbidden ? forbidden(r.errors[0]) : validation('Revisa los datos de redes y WhatsApp', ctx.user.role === 'admin' ? r.errors : plainDetails(r.errors, plain));
  if (!r.changes.length) return { ...current, commit: null };
  const message = commitMessage('actualizar', 'redes y WhatsApp', ctx.user.username, { changes: r.changes }, 'settings');
  let written: Awaited<ReturnType<typeof ctx.store.write>>;
  try {
    written = await ctx.store.write(SETTINGS_PATH, serializeJson(r.value), message, current.sha);
  } catch (e) {
    // Otro guardado entre la lectura y la escritura: el almacén da ConflictError (code conflict) con la ruta
    if (e instanceof HttpError && e.code === 'conflict') throw conflict(STALE);
    throw e;
  }
  return { data: r.value, sha: written.sha, path: SETTINGS_PATH, commit: written.commit };
}
