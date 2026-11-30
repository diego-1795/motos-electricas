import type { SettingsEntry, SettingsPatch, SettingsWriteResult } from '../../../../src/domain/admin';
import { canPerform, commitMessage } from '../../../../src/domain/adminPolicy';
import { applySettingsPatch, parseContactSettings } from '../../../../src/domain/contactSettings';
import { serializeJson } from './github';
import type { HandlerContext } from './handlers';
import { badRequest, conflict, forbidden, isPlainObject, notFound, upstream, validation } from './http';

/**
 * Redes sociales, número y mensajes de WhatsApp (ADR-041). Admin y editor; el número solo el admin
 * (lo decide applySettingsPatch → 403). Las reglas están en src/domain/contactSettings.ts: aquí solo
 * lectura, control de concurrencia por sha y escritura con el formato del repo (serializeJson).
 */

export const SETTINGS_PATH = 'src/content/settings/contact.json';

/** Fichero del repo validado. JSON roto o datos inválidos → 502 con el motivo (se corrige por git). */
export async function getSettings(ctx: HandlerContext): Promise<SettingsEntry> {
  if (!canPerform(ctx.user.role, 'settings')) throw forbidden();
  const file = await ctx.store.read(SETTINGS_PATH);
  if (!file) throw notFound(`No existe ${SETTINGS_PATH} en el repositorio`);
  let raw: unknown;
  try {
    raw = JSON.parse(file.content);
  } catch {
    throw upstream(`El fichero ${SETTINGS_PATH} del repositorio no es JSON válido`);
  }
  const parsed = parseContactSettings(raw);
  if (!parsed.ok) throw upstream(`El fichero ${SETTINGS_PATH} del repositorio no pasa la validación; corrígelo por git`, parsed.errors);
  return { data: parsed.value, sha: file.sha, path: file.path };
}

/** PATCH: sha antiguo → 409; editor que cambia el número → 403; datos inválidos → 422; sin cambios → sin commit. */
export async function patchSettings(ctx: HandlerContext, body: unknown): Promise<SettingsWriteResult> {
  if (!canPerform(ctx.user.role, 'settings')) throw forbidden();
  if (!isPlainObject(body)) throw badRequest('El cuerpo debe ser un objeto');
  if (typeof body.sha !== 'string' || !body.sha.trim()) throw badRequest('Falta el sha actual del fichero en el cuerpo');
  const current = await getSettings(ctx);
  if (body.sha !== current.sha) throw conflict('Las redes y los mensajes de WhatsApp cambiaron desde que los cargaste: recarga e inténtalo de nuevo');
  const r = applySettingsPatch(current.data, body as unknown as SettingsPatch, ctx.user.role);
  if (!r.ok) throw r.forbidden ? forbidden(r.errors[0]) : validation('Revisa los datos de redes y WhatsApp', r.errors);
  if (!r.changes.length) return { ...current, commit: null };
  const message = commitMessage('actualizar', 'redes y WhatsApp', ctx.user.username, { changes: r.changes }, 'settings');
  // Sha desfasado entre la lectura y la escritura → ConflictError (409) desde el almacén
  const written = await ctx.store.write(SETTINGS_PATH, serializeJson(r.value), message, current.sha);
  return { data: r.value, sha: written.sha, path: SETTINGS_PATH, commit: written.commit };
}
