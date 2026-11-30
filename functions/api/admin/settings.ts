import { canPerform } from '../../../src/domain/adminPolicy';
import type { Data, Env } from './_lib/env';
import { githubStore } from './_lib/github';
import { forbidden, readJsonBody, respond } from './_lib/http';
import { getSettings, patchSettings } from './_lib/settings';

/**
 * GET   /api/admin/settings → SettingsEntry                       (admin y editor)
 * PATCH /api/admin/settings SettingsPatch → SettingsWriteResult   (admin y editor; el número solo el admin, ADR-041)
 * Sesión, origen y no-store los pone _middleware.ts (ADR-024). Rol → cuerpo → almacén, como routes.ts
 * (los handlers vuelven a comprobar el rol).
 */
export const onRequestGet: PagesFunction<Env, any, Data> = (context) =>
  respond(() => {
    if (!canPerform(context.data.user.role, 'settings')) throw forbidden();
    return getSettings({ store: githubStore(context.env), user: context.data.user });
  });

export const onRequestPatch: PagesFunction<Env, any, Data> = (context) =>
  respond(async () => {
    if (!canPerform(context.data.user.role, 'settings')) throw forbidden();
    const body = await readJsonBody(context.request);
    return patchSettings({ store: githubStore(context.env), user: context.data.user }, body);
  });
