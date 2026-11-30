# Plan B — "Redes sociales y WhatsApp" en el panel

> **Para agentes:** SUB-SKILL OBLIGATORIO: usa superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans para ejecutar este plan tarea a tarea. Los pasos usan casillas (`- [ ]`) para el seguimiento. Antes de repartir, pregunta a Diego cómo quiere el reparto; los subagentes van siempre en Fable. Es independiente del plan A (`docs/27`): se pueden hacer en cualquier orden.

**Objetivo:** que los enlaces de redes, el número de WhatsApp y los mensajes predefinidos se editen desde una pestaña del panel. Admin y editor cambian redes y mensajes; el número solo lo cambia el admin.

**Arquitectura:**
- Una sola fuente de verdad, `src/content/settings/contact.json`, validada por una función pura (`src/domain/contactSettings.ts`, sin zod, porque también va en las islas).
- `src/config/site.ts` lee ese fichero, y un dato mal formado rompe el build. `WhatsAppMessageBuilder` toma de ahí sus mensajes.
- En el servidor, `GET`/`PATCH /api/admin/settings`, con la operación nueva `settings` para los dos roles. Si el editor intenta cambiar el número, el servidor responde 403.
- Una pestaña nueva del panel, `ContactPanel`.

**Tecnologías:** Astro 7 estático, Preact y Pages Functions. Tests con vitest y Playwright (API mockeada).

**Spec:** `docs/26-spec-textos-y-contacto.md`, parte B. **ADR:** 041.

**Cambio respecto al spec:** los emojis en los mensajes **bloquean el guardado** (error en llano) en lugar de solo avisar. Si solo avisaran, un emoji guardado desde el panel volvería a salir como "�" en WhatsApp Web (ADR-039) y rompería `tests/unit/whatsapp-no-emoji.test.ts`. Por la misma razón `validate-content.mjs` no duplica la validación: la hace el build al importar `site.ts`.

**Verificación (CLAUDE.md):** `npm run check && npm run build && npm test`, más `npx playwright test`.

---

## Mapa de ficheros

| Fichero | Qué hace |
|---|---|
| `src/domain/contactSettings.ts` (nuevo) | Tipos, `parseContactSettings`, `applySettingsPatch`, `contactChanges`, `phoneDisplay`, `hasEmoji`, etiquetas |
| `src/content/settings/contact.json` (nuevo) | Redes (las de raiden.peru), número y mensajes |
| `src/config/site.ts` | `social`, `whatsappNumber`, `phoneDisplay` y `messages` salen del JSON; fuera `PUBLIC_WHATSAPP_NUMBER` |
| `src/services/whatsapp/WhatsAppMessageBuilder.ts` | Mensajes desde `site.messages`; `{modelo}` en la consulta; `GENERAL_MESSAGE` |
| `src/components/ui/WhatsAppLink.astro` | Usa `GENERAL_MESSAGE` |
| `src/domain/adminPolicy.ts` | Operación `settings` (admin y editor); ámbito de commit `settings` |
| `src/domain/admin.ts` | `SettingsEntry`, `SettingsWriteResult` y el contrato de la ruta |
| `functions/api/admin/_lib/settings.ts` (nuevo) | `getSettings`, `patchSettings` |
| `functions/api/admin/settings.ts` (nuevo) | Ruta GET/PATCH |
| `src/services/admin/AdminApiClient.ts` | `settingsGet`, `settingsPatch` |
| `src/islands/admin/ContactPanel.tsx` (nuevo) | La pestaña |
| `src/islands/admin/context.ts`, `AdminApp.tsx` | Pestaña `contacto` |
| `src/styles/admin.css` | Vista previa del mensaje |
| `.github/workflows/ci.yml` | El guardarraíl de teléfonos admite el JSON |
| `tests/e2e/helpers.ts`, `playwright.config.ts`, `.env.example` | Sin `PUBLIC_WHATSAPP_NUMBER` |
| Tests | `tests/unit/contactSettings.test.ts`, `tests/unit/admin-settings.test.ts` (nuevos), `admin-policy`, `whatsapp`; e2e en `admin.spec.ts` |
| Docs | ADR-041, `docs/24`, `docs/19`, `docs/13` |

---

### Tarea 1: `contactSettings.ts`, el esquema puro

**Ficheros:**
- Crear: `src/domain/contactSettings.ts`
- Test: `tests/unit/contactSettings.test.ts`

- [ ] **Paso 1: escribir el test que falla**

```ts
// tests/unit/contactSettings.test.ts
import { describe, it, expect } from 'vitest';
import { applySettingsPatch, contactChanges, hasEmoji, parseContactSettings, phoneDisplay, type ContactSettings } from '../../src/domain/contactSettings';

const ok = (): ContactSettings => ({
  social: { tiktok: 'https://www.tiktok.com/@raiden.peru', instagram: 'https://www.instagram.com/raiden.peru/', facebook: 'https://www.facebook.com/RaidenPeruOficial/', youtube: '' },
  whatsappNumber: '51900000000',
  messages: {
    general: 'Hola, me gustaría recibir asesoría.',
    inquiry: 'Hola, me interesa el modelo {modelo}.',
    orderGreeting: 'Hola, estoy interesado en realizar el siguiente pedido:',
    orderClosing: '¿Pueden confirmarme disponibilidad?',
    support: 'Hola, necesito soporte técnico.',
  },
});
const errorsOf = (raw: unknown) => {
  const r = parseContactSettings(raw);
  return r.ok ? [] : r.errors;
};

describe('parseContactSettings', () => {
  it('acepta una configuración correcta y la devuelve igual', () => {
    expect(parseContactSettings(ok())).toEqual({ ok: true, value: ok() });
  });
  it('redes: vacía o https del dominio de esa red', () => {
    expect(errorsOf({ ...ok(), social: { ...ok().social, tiktok: 'https://evil.com/@raiden' } })).toEqual(['TikTok: pon el enlace completo del perfil (https://www.tiktok.com/…)']);
    expect(errorsOf({ ...ok(), social: { ...ok().social, instagram: 'http://www.instagram.com/x' } })).toHaveLength(1);
    expect(errorsOf({ ...ok(), social: { ...ok().social, youtube: 'https://youtu.be/abc' } })).toEqual([]);
    expect(errorsOf({ ...ok(), social: { ...ok().social, facebook: 'https://facebook.com.evil.com/x' } })).toHaveLength(1);
  });
  it('número: 51 + móvil de 9 cifras que empieza por 9', () => {
    for (const n of ['51800000000', '5190000000', '+51900000000', '34900000000']) expect(errorsOf({ ...ok(), whatsappNumber: n }), n).toHaveLength(1);
  });
  it('mensajes: obligatorios, máximo 500, sin emojis y {modelo} una vez en la consulta', () => {
    const m = ok().messages;
    expect(errorsOf({ ...ok(), messages: { ...m, general: '  ' } })).toEqual(['Asesoría general: es obligatorio']);
    expect(errorsOf({ ...ok(), messages: { ...m, support: 'x'.repeat(501) } })).toEqual(['Soporte técnico: máximo 500 caracteres']);
    expect(errorsOf({ ...ok(), messages: { ...m, general: 'Hola 👋' } })).toEqual(['Asesoría general: quita los emojis, en WhatsApp Web se ven como «�»']);
    expect(errorsOf({ ...ok(), messages: { ...m, inquiry: 'Hola' } })).toEqual(['Consulta de un modelo: tiene que llevar {modelo} una vez']);
    expect(errorsOf({ ...ok(), messages: { ...m, inquiry: '{modelo} y {modelo}' } })).toHaveLength(1);
  });
  it('rechaza claves desconocidas y formas incorrectas', () => {
    expect(errorsOf('x')).toEqual(['La configuración de contacto debe ser un objeto']);
    expect(errorsOf({ ...ok(), extra: 1 })).toEqual(['campo no permitido: extra']);
  });
});

describe('applySettingsPatch', () => {
  it('el editor cambia redes y mensajes; describe los cambios', () => {
    const r = applySettingsPatch(ok(), { sha: 's', social: { tiktok: 'https://www.tiktok.com/@otra' }, messages: { orderGreeting: 'Hola, quiero pedir:' } }, 'editor');
    expect(r.ok && r.changes).toEqual(['redes: TikTok', 'mensajes: Pedido: saludo']);
  });
  it('el editor no puede cambiar el número (forbidden); el admin sí', () => {
    expect(applySettingsPatch(ok(), { sha: 's', whatsappNumber: '51911111111' }, 'editor')).toEqual({ ok: false, forbidden: true, errors: ['El número de WhatsApp solo lo cambia el administrador'] });
    const r = applySettingsPatch(ok(), { sha: 's', whatsappNumber: '51911111111' }, 'admin');
    expect(r.ok && r.changes).toEqual(['número de WhatsApp: +51 900 000 000 → +51 911 111 111']);
  });
  it('mandar el mismo número como editor no es un cambio ni un error', () => {
    expect(applySettingsPatch(ok(), { sha: 's', whatsappNumber: '51900000000' }, 'editor')).toEqual({ ok: true, value: ok(), changes: [] });
  });
  it('claves desconocidas → error', () => {
    const r = applySettingsPatch(ok(), { sha: 's', otra: 1 } as never, 'admin');
    expect(r.ok).toBe(false);
  });
});

describe('ayudas', () => {
  it('phoneDisplay y hasEmoji', () => {
    expect(phoneDisplay('51989853431')).toBe('+51 989 853 431');
    expect(hasEmoji('Hola 👋')).toBe(true);
    expect(hasEmoji('Hola, ¿qué tal? • ok')).toBe(false);
  });
  it('contactChanges sin cambios → []', () => {
    expect(contactChanges(ok(), ok())).toEqual([]);
  });
});
```

- [ ] **Paso 2: comprobar que falla**

Ejecuta: `npx vitest run tests/unit/contactSettings.test.ts`
Esperado: FAIL con "Failed to resolve import".

- [ ] **Paso 3: implementación**

```ts
// src/domain/contactSettings.ts
import type { AdminRole } from './admin';

/**
 * Redes sociales, número de WhatsApp y mensajes predefinidos (ADR-041). Fuente única:
 * src/content/settings/contact.json, que se edita desde el panel. Puro y sin zod (también va en las islas).
 */

export const SOCIAL_NETWORKS = ['tiktok', 'instagram', 'facebook', 'youtube'] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];
export const MESSAGE_KEYS = ['general', 'inquiry', 'orderGreeting', 'orderClosing', 'support'] as const;
export type MessageKey = (typeof MESSAGE_KEYS)[number];

export interface ContactSettings {
  social: Record<SocialNetwork, string>;
  /** 51 + móvil de 9 cifras, sin "+" */
  whatsappNumber: string;
  messages: Record<MessageKey, string>;
}

export interface SettingsPatch {
  sha: string;
  social?: Partial<Record<SocialNetwork, string>>;
  messages?: Partial<Record<MessageKey, string>>;
  /** Solo el administrador */
  whatsappNumber?: string;
}

export const MODEL_PLACEHOLDER = '{modelo}';
export const MAX_MESSAGE = 500;

export const SOCIAL_LABEL: Record<SocialNetwork, string> = { tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube' };
const SOCIAL_HOSTS: Record<SocialNetwork, string[]> = { tiktok: ['tiktok.com'], instagram: ['instagram.com'], facebook: ['facebook.com'], youtube: ['youtube.com', 'youtu.be'] };

export const MESSAGE_LABEL: Record<MessageKey, { label: string; where: string }> = {
  general: { label: 'Asesoría general', where: 'Botón flotante de WhatsApp y botones de asesoría.' },
  inquiry: { label: 'Consulta de un modelo', where: 'Botón "Consultar por WhatsApp" de cada moto. {modelo} se cambia solo por el nombre y la versión.' },
  orderGreeting: { label: 'Pedido: saludo', where: 'Primera línea del pedido que se envía desde el carrito.' },
  orderClosing: { label: 'Pedido: cierre', where: 'Última línea del pedido del carrito.' },
  support: { label: 'Soporte técnico', where: 'Botones de servicio técnico y de la portada.' },
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F]/;
const WHATSAPP_RE = /^519\d{8}$/;
const PICTO = /\p{Extended_Pictographic}/u;

export const hasEmoji = (s: string): boolean => PICTO.test(s);

/** "51989853431" → "+51 989 853 431" */
export const phoneDisplay = (n: string): string => `+${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5, 8)} ${n.slice(8)}`;

function socialOk(url: string, network: SocialNetwork): boolean {
  if (!url) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && SOCIAL_HOSTS[network].some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

export function parseContactSettings(raw: unknown): { ok: true; value: ContactSettings } | { ok: false; errors: string[] } {
  if (!isObj(raw)) return { ok: false, errors: ['La configuración de contacto debe ser un objeto'] };
  const errors = Object.keys(raw).filter((k) => !['social', 'whatsappNumber', 'messages'].includes(k)).map((k) => `campo no permitido: ${k}`);
  const social = raw.social;
  if (!isObj(social)) errors.push('social debe ser un objeto red → enlace');
  else {
    for (const k of Object.keys(social)) if (!(SOCIAL_NETWORKS as readonly string[]).includes(k)) errors.push(`red desconocida: ${k}`);
    for (const n of SOCIAL_NETWORKS) {
      const v = social[n];
      if (typeof v !== 'string' || !socialOk(v.trim(), n)) errors.push(`${SOCIAL_LABEL[n]}: pon el enlace completo del perfil (https://www.${SOCIAL_HOSTS[n][0]}/…)`);
    }
  }
  if (typeof raw.whatsappNumber !== 'string' || !WHATSAPP_RE.test(raw.whatsappNumber)) errors.push('Número de WhatsApp: 51 seguido de un móvil de 9 cifras que empieza por 9, sin espacios ni "+"');
  const messages = raw.messages;
  if (!isObj(messages)) errors.push('messages debe ser un objeto');
  else {
    for (const k of Object.keys(messages)) if (!(MESSAGE_KEYS as readonly string[]).includes(k)) errors.push(`mensaje desconocido: ${k}`);
    for (const k of MESSAGE_KEYS) {
      const v = messages[k];
      const label = MESSAGE_LABEL[k].label;
      if (typeof v !== 'string' || !v.trim()) errors.push(`${label}: es obligatorio`);
      else if (v.trim().length > MAX_MESSAGE) errors.push(`${label}: máximo ${MAX_MESSAGE} caracteres`);
      else if (CONTROL.test(v)) errors.push(`${label}: tiene caracteres no permitidos`);
      else if (hasEmoji(v)) errors.push(`${label}: quita los emojis, en WhatsApp Web se ven como «�»`);
      else if (k === 'inquiry' && v.split(MODEL_PLACEHOLDER).length !== 2) errors.push(`${label}: tiene que llevar ${MODEL_PLACEHOLDER} una vez`);
    }
  }
  if (errors.length) return { ok: false, errors };
  const s = social as Record<SocialNetwork, string>;
  const m = messages as Record<MessageKey, string>;
  return {
    ok: true,
    value: {
      social: Object.fromEntries(SOCIAL_NETWORKS.map((n) => [n, s[n].trim()])) as Record<SocialNetwork, string>,
      whatsappNumber: raw.whatsappNumber as string,
      messages: Object.fromEntries(MESSAGE_KEYS.map((k) => [k, m[k].trim()])) as Record<MessageKey, string>,
    },
  };
}

/** Qué cambia, para el cuerpo del commit */
export function contactChanges(before: ContactSettings, after: ContactSettings): string[] {
  const out: string[] = [];
  const nets = SOCIAL_NETWORKS.filter((n) => before.social[n] !== after.social[n]).map((n) => SOCIAL_LABEL[n]);
  if (nets.length) out.push(`redes: ${nets.join(', ')}`);
  const msgs = MESSAGE_KEYS.filter((k) => before.messages[k] !== after.messages[k]).map((k) => MESSAGE_LABEL[k].label);
  if (msgs.length) out.push(`mensajes: ${msgs.join(', ')}`);
  if (before.whatsappNumber !== after.whatsappNumber) out.push(`número de WhatsApp: ${phoneDisplay(before.whatsappNumber)} → ${phoneDisplay(after.whatsappNumber)}`);
  return out;
}

const PATCH_KEYS = new Set(['sha', 'social', 'messages', 'whatsappNumber']);

/** Aplica un PATCH del panel. El número solo lo cambia el administrador (forbidden → 403). */
export function applySettingsPatch(
  current: ContactSettings,
  patch: SettingsPatch,
  role: AdminRole,
): { ok: true; value: ContactSettings; changes: string[] } | { ok: false; errors: string[]; forbidden?: true } {
  const unknown = Object.keys(patch).filter((k) => !PATCH_KEYS.has(k));
  if (unknown.length) return { ok: false, errors: unknown.map((k) => `campo no permitido en PATCH: ${k}`) };
  if (patch.social !== undefined && !isObj(patch.social)) return { ok: false, errors: ['social debe ser un objeto'] };
  if (patch.messages !== undefined && !isObj(patch.messages)) return { ok: false, errors: ['messages debe ser un objeto'] };
  const number = patch.whatsappNumber ?? current.whatsappNumber;
  if (role !== 'admin' && number !== current.whatsappNumber) return { ok: false, forbidden: true, errors: ['El número de WhatsApp solo lo cambia el administrador'] };
  const parsed = parseContactSettings({
    social: { ...current.social, ...(patch.social ?? {}) },
    whatsappNumber: number,
    messages: { ...current.messages, ...(patch.messages ?? {}) },
  });
  if (!parsed.ok) return parsed;
  return { ok: true, value: parsed.value, changes: contactChanges(current, parsed.value) };
}
```

> El ejemplo del mensaje de error del número no lleva un número real a propósito: el guardarraíl de la CI rechaza cualquier `519XXXXXXXX` en `src` fuera de los ficheros permitidos.

> **Implementado con cambios tras la revisión** (el código de `src/domain/contactSettings.ts` manda sobre este borrador):
> - El error de emoji nombra los caracteres: "quita «👋», en WhatsApp Web los emojis y algunos símbolos se ven como «�»".
> - Las redes se guardan normalizadas (`u.href`) y exigen `https://` escrito, sin usuario, contraseña ni puerto.
> - `HIDDEN` es la misma regex que en `textsEdit.ts`: incluye los invisibles de ancho cero y el guion blando. Se admiten saltos de línea y tabulador.
> - En la consulta, `{modelo}` debe aparecer una vez y con esa forma exacta, que es la que sustituye el builder (Tarea 3). En los demás mensajes, cualquier variante (`{Modelo}`, `{ modelo }`) es un error.

- [ ] **Paso 4: comprobar que pasa**

Ejecuta: `npx vitest run tests/unit/contactSettings.test.ts`
Esperado: PASS (13 tests).

- [ ] **Paso 5: commit**

```bash
git add src/domain/contactSettings.ts tests/unit/contactSettings.test.ts
git commit -m "feat(domain): esquema de redes, número y mensajes de WhatsApp (ADR-041)"
```

---

### Tarea 2: `contact.json` como fuente única en `site.ts`

**Ficheros:**
- Crear: `src/content/settings/contact.json`
- Modificar: `src/config/site.ts` (líneas 18-31)
- Modificar: `.github/workflows/ci.yml` (guardarraíl, líneas 46-53)
- Modificar: `tests/e2e/helpers.ts:5-6`, `playwright.config.ts:42-43`, `.env.example:13`
- Test: `tests/unit/contactSettings.test.ts` (añadir)

- [ ] **Paso 1: escribir el test que falla**

Añade a `tests/unit/contactSettings.test.ts`:

```ts
import { readFileSync } from 'node:fs';
import { site } from '../../src/config/site';

describe('contact.json real', () => {
  const raw = JSON.parse(readFileSync('src/content/settings/contact.json', 'utf8'));
  it('es válido y es lo que usa la web', () => {
    const r = parseContactSettings(raw);
    expect(r.ok).toBe(true);
    expect(site.social).toEqual(raw.social);
    expect(site.whatsappNumber).toBe(raw.whatsappNumber);
    expect(site.phoneDisplay).toBe(phoneDisplay(raw.whatsappNumber));
    expect(site.messages).toEqual(raw.messages);
  });
  it('las redes son las de RAIDEN Perú (cliente, 2026-11-29)', () => {
    expect(raw.social).toMatchObject({
      tiktok: 'https://www.tiktok.com/@raiden.peru',
      instagram: 'https://www.instagram.com/raiden.peru/',
      facebook: 'https://www.facebook.com/RaidenPeruOficial/',
    });
  });
});
```

- [ ] **Paso 2: comprobar que falla**

Ejecuta: `npx vitest run tests/unit/contactSettings.test.ts`
Esperado: FAIL con "ENOENT … contact.json".

- [ ] **Paso 3a: crear `src/content/settings/contact.json`**

Copia los mensajes actuales de `WhatsAppMessageBuilder.ts` y `WhatsAppLink.astro` (ya sin emojis, ADR-039) para que la web no cambie:

```json
{
  "social": {
    "tiktok": "https://www.tiktok.com/@raiden.peru",
    "instagram": "https://www.instagram.com/raiden.peru/",
    "facebook": "https://www.facebook.com/RaidenPeruOficial/",
    "youtube": ""
  },
  "whatsappNumber": "51989853431",
  "messages": {
    "general": "Hola, me gustaría recibir asesoría para elegir mi bicimoto eléctrica RAIDEN.",
    "inquiry": "Hola, me interesa el modelo {modelo}. ¿Pueden darme más información sobre disponibilidad, precio y condiciones de compra?",
    "orderGreeting": "Hola, estoy interesado en realizar el siguiente pedido:",
    "orderClosing": "¿Pueden confirmarme disponibilidad y condiciones de compra?",
    "support": "Hola, necesito soporte técnico para mi bicimoto RAIDEN. Modelo: ___ . Problema: ___"
  }
}
```

> El número es el que hoy sirve producción (`api.whatsapp.com/send?phone=51989853431`, comprobado el 2026-11-29).

- [ ] **Paso 3b: `site.ts`**

Arriba del fichero:

```ts
import contactRaw from '../content/settings/contact.json';
import { parseContactSettings, phoneDisplay } from '../domain/contactSettings';

/** Redes, número y mensajes de WhatsApp: se editan desde el panel (ADR-041). Un dato mal formado rompe el build. */
const contact = (() => {
  const r = parseContactSettings(contactRaw);
  if (!r.ok) throw new Error(`src/content/settings/contact.json no es válido:\n- ${r.errors.join('\n- ')}`);
  return r.value;
})();
```

Dentro de `site`, sustituye `phoneDisplay`, `whatsappNumber` y `social` por:

```ts
  /** Número visible (formato humano), calculado del de WhatsApp */
  phoneDisplay: phoneDisplay(contact.whatsappNumber),
```

```ts
  /** Número en formato internacional sin "+" (51 + 9 cifras); se cambia en el panel, solo el administrador */
  whatsappNumber: contact.whatsappNumber,
```

```ts
  social: contact.social,
  /** Mensajes predefinidos de WhatsApp (sin emojis, ADR-039); solo los usa WhatsAppMessageBuilder */
  messages: contact.messages,
```

Actualiza el comentario de cabecera: contacto y redes salen de `contact.json`.

- [ ] **Paso 3c: guardarraíl de la CI, Playwright y ejemplo de entorno**

En `.github/workflows/ci.yml`, cambia el comentario y el filtro:

```yaml
      # Guardarraíl: el número de WhatsApp solo puede vivir en src/content/settings/contact.json (ADR-041).
```

```yaml
            | grep -v -E '^src/content/settings/contact\.json:' || true)
```

En `tests/e2e/helpers.ts`:

```ts
import { readFileSync } from 'node:fs';

/** Número de WhatsApp de la web (src/content/settings/contact.json, ADR-041). */
export const WA_NUMBER: string = JSON.parse(readFileSync('src/content/settings/contact.json', 'utf8')).whatsappNumber;
```

En `playwright.config.ts`, borra la línea `PUBLIC_WHATSAPP_NUMBER: …` y su comentario. En `.env.example`, borra la línea `PUBLIC_WHATSAPP_NUMBER=…` y deja un comentario: `# El número de WhatsApp se edita en el panel (src/content/settings/contact.json, ADR-041)`.

Busca otros usos con `grep -rn "PUBLIC_WHATSAPP_NUMBER" src tests scripts playwright.config.ts`. Si `src/env.d.ts` la declara, bórrala de ahí.

- [ ] **Paso 4: comprobar que pasa**

Ejecuta: `npx vitest run tests/unit/contactSettings.test.ts && npm run check && npm run build && npm test`
Esperado: PASS. En el build, `grep -o 'phone=51989853431' dist/index.html | head -1` sigue dando el número, y el pie enlaza a `instagram.com/raiden.peru`.

Prueba también el guardarraíl en local:

```bash
grep -rnE "\+51[0-9 ]{9,12}|\b51?9[0-9]{8}\b" src public | grep -v -E '^src/content/settings/contact\.json:' || echo "guardarraíl OK"
```

Esperado: `guardarraíl OK`.

- [ ] **Paso 5: commit**

```bash
git add src/content/settings/contact.json src/config/site.ts .github/workflows/ci.yml tests/e2e/helpers.ts playwright.config.ts .env.example tests/unit/contactSettings.test.ts
git commit -m "feat(config): redes, número y mensajes de WhatsApp en contact.json; redes de RAIDEN Perú (ADR-041)"
```

---

### Tarea 3: `WhatsAppMessageBuilder` toma los mensajes de `site.messages`

**Ficheros:**
- Modificar: `src/services/whatsapp/WhatsAppMessageBuilder.ts`
- Modificar: `src/components/ui/WhatsAppLink.astro:20`
- Test: `tests/unit/whatsapp.test.ts`

- [ ] **Paso 1: escribir el test que falla**

Añade a `tests/unit/whatsapp.test.ts`:

```ts
import { site } from '../../src/config/site';
import { GENERAL_MESSAGE } from '../../src/services/whatsapp/WhatsAppMessageBuilder';

describe('mensajes desde contact.json (ADR-041)', () => {
  it('saludo, cierre, soporte y asesoría son los del panel', () => {
    const msg = buildMessage(emptyCart());
    expect(msg.startsWith(site.messages.orderGreeting)).toBe(true);
    expect(msg.endsWith(site.messages.orderClosing)).toBe(true);
    expect(SUPPORT_MESSAGE).toBe(site.messages.support);
    expect(GENERAL_MESSAGE).toBe(site.messages.general);
  });
  it('la consulta rellena {modelo} con nombre y versión', () => {
    expect(buildInquiryMessage('Golden Eagle', 'Premium')).toBe(site.messages.inquiry.replace('{modelo}', 'Golden Eagle (Premium)'));
    expect(buildInquiryMessage('Golden Eagle')).not.toContain('{modelo}');
  });
});
```

- [ ] **Paso 2: comprobar que falla**

Ejecuta: `npx vitest run tests/unit/whatsapp.test.ts`
Esperado: FAIL, porque `GENERAL_MESSAGE` no existe.

- [ ] **Paso 3: implementación**

En `WhatsAppMessageBuilder.ts`:

```ts
import { site } from '../../config/site';
import { MODEL_PLACEHOLDER } from '../../domain/contactSettings';
```

```ts
const DEFAULT_GREETING = site.messages.orderGreeting;
const DEFAULT_CLOSING = site.messages.orderClosing;
```

```ts
/** Mensaje corto para "Consultar por WhatsApp" desde una ficha de producto ({modelo} → "Nombre (Versión)") */
export function buildInquiryMessage(productName: string, variantName?: string): string {
  return site.messages.inquiry.replace(MODEL_PLACEHOLDER, variantName ? `${productName} (${variantName})` : productName);
}
```

```ts
/** Mensaje de soporte para /servicio-tecnico (campos a rellenar por el cliente) */
export const SUPPORT_MESSAGE = site.messages.support;

/** Asesoría general: botón flotante y botones sin mensaje propio */
export const GENERAL_MESSAGE = site.messages.general;
```

Actualiza el comentario de cabecera: los textos salen de `contact.json` (ADR-041) y este sigue siendo el único sitio que los monta.

En `WhatsAppLink.astro:20`, sustituye el literal por `GENERAL_MESSAGE` (impórtalo junto a `buildInquiryMessage`).

- [ ] **Paso 4: comprobar que pasa**

Ejecuta: `npx vitest run tests/unit/whatsapp.test.ts tests/unit/whatsapp-no-emoji.test.ts && npm run check`
Esperado: PASS. Los tests anteriores siguen en verde porque los textos del JSON son los mismos.

- [ ] **Paso 5: commit**

```bash
git add src/services/whatsapp/WhatsAppMessageBuilder.ts src/components/ui/WhatsAppLink.astro tests/unit/whatsapp.test.ts
git commit -m "refactor(whatsapp): los mensajes predefinidos salen de contact.json (ADR-041)"
```

---

### Tarea 4: API del panel, `GET`/`PATCH /api/admin/settings`

**Ficheros:**
- Modificar: `src/domain/adminPolicy.ts` (`Operation`, línea 18; permisos por rol, líneas 21-22; `CommitScope`, línea 196)
- Modificar: `src/domain/admin.ts` (contrato y tipos)
- Crear: `functions/api/admin/_lib/settings.ts`, `functions/api/admin/settings.ts`
- Test: `tests/unit/admin-settings.test.ts` (nuevo) y `tests/unit/admin-policy.test.ts`

- [ ] **Paso 1: escribir el test que falla**

```ts
// tests/unit/admin-settings.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import type { AdminUser } from '../../src/domain/admin';
import { HttpError } from '../../functions/api/admin/_lib/http';
import { SETTINGS_PATH, getSettings, patchSettings } from '../../functions/api/admin/_lib/settings';
import { memoryStore, type MemoryStore } from './memoryStore';

const contact = JSON.parse(readFileSync('src/content/settings/contact.json', 'utf8'));
const admin: AdminUser = { username: 'admin', role: 'admin', admins: ['admin'], editors: ['william'], localMode: true, branch: 'main' };
const editor: AdminUser = { ...admin, username: 'william', role: 'editor' };
let store: MemoryStore;
const fails = async (p: Promise<unknown>): Promise<HttpError> => {
  const e = await p.then(() => null).catch((err: unknown) => err);
  expect(e).toBeInstanceOf(HttpError);
  return e as HttpError;
};

beforeEach(() => {
  store = memoryStore({ [SETTINGS_PATH]: contact });
});

describe('settings (ADR-041)', () => {
  it('GET devuelve datos, sha y ruta a los dos roles', async () => {
    const e = await getSettings({ store, user: editor });
    expect(e).toEqual({ data: contact, sha: 'sha-1', path: SETTINGS_PATH });
  });

  it('el editor cambia una red: commit "chore(settings): actualizar redes y WhatsApp por william"', async () => {
    const r = await patchSettings({ store, user: editor }, { sha: 'sha-1', social: { tiktok: 'https://www.tiktok.com/@otra' } });
    expect(r.commit?.message).toBe('chore(settings): actualizar redes y WhatsApp por william\n\nredes: TikTok');
    expect(r.data.social.tiktok).toBe('https://www.tiktok.com/@otra');
    expect(JSON.parse(store.files.get(SETTINGS_PATH)!.content).social.tiktok).toBe('https://www.tiktok.com/@otra');
  });

  it('el editor no puede cambiar el número: 403 y nada escrito', async () => {
    const e = await fails(patchSettings({ store, user: editor }, { sha: 'sha-1', whatsappNumber: '51911111111' }));
    expect(e.code).toBe('forbidden');
    expect(store.writes).toHaveLength(0);
  });

  it('el admin sí; sha antiguo → 409; datos inválidos → 422; sin cambios → sin commit', async () => {
    const r = await patchSettings({ store, user: admin }, { sha: 'sha-1', whatsappNumber: '51911111111' });
    expect(r.commit).not.toBeNull();
    expect((await fails(patchSettings({ store, user: admin }, { sha: 'sha-1', messages: { general: 'x' } }))).code).toBe('conflict');
    expect((await fails(patchSettings({ store, user: admin }, { sha: r.sha, messages: { general: 'Hola 👋' } }))).code).toBe('validation');
    const same = await patchSettings({ store, user: admin }, { sha: r.sha, messages: { general: r.data.messages.general } });
    expect(same.commit).toBeNull();
  });
});
```

Añade a `tests/unit/admin-policy.test.ts`:

```ts
  it('settings: admin y editor (el número lo filtra applySettingsPatch, ADR-041)', () => {
    expect(canPerform('admin', 'settings')).toBe(true);
    expect(canPerform('editor', 'settings')).toBe(true);
  });
```

(Si ese fichero fija la lista completa de operaciones por rol, añade `'settings'` a esa lista esperada.)

- [ ] **Paso 2: comprobar que falla**

Ejecuta: `npx vitest run tests/unit/admin-settings.test.ts tests/unit/admin-policy.test.ts`
Esperado: FAIL con "Failed to resolve import …/_lib/settings".

- [ ] **Paso 3: implementación**

En `src/domain/adminPolicy.ts`:

```ts
export type Operation = 'read' | 'patch' | 'put' | 'delete' | 'blog' | 'blogImage' | 'upload' | 'users' | 'settings';
```

```ts
  admin: ['read', 'patch', 'put', 'delete', 'blog', 'blogImage', 'upload', 'users', 'settings'],
  editor: ['read', 'patch', 'blog', 'settings'],
```

```ts
export type CommitScope = 'catalog' | 'blog' | 'assets' | 'settings';
```

Añade a la lista de operaciones del JSDoc de cabecera que `settings` (redes, mensajes y número; el número solo el admin) es de los dos roles.

En `src/domain/admin.ts`, al contrato de rutas del comentario de cabecera:

```ts
 *   GET    /api/admin/settings               → SettingsEntry                          (admin y editor)
 *   PATCH  /api/admin/settings               SettingsPatch → SettingsWriteResult      (admin y editor; número solo admin)
```

y los tipos:

```ts
import type { ContactSettings } from './contactSettings';
export type { SettingsPatch } from './contactSettings';

export interface SettingsEntry {
  data: ContactSettings;
  sha: string;
  path: string;
}

export interface SettingsWriteResult extends SettingsEntry {
  commit: CommitInfo | null;
}
```

```ts
// functions/api/admin/_lib/settings.ts
import type { SettingsEntry, SettingsPatch, SettingsWriteResult } from '../../../../src/domain/admin';
import { canPerform, commitMessage } from '../../../../src/domain/adminPolicy';
import { applySettingsPatch, parseContactSettings } from '../../../../src/domain/contactSettings';
import { serializeJson } from './github';
import type { HandlerContext } from './handlers';
import { badRequest, conflict, forbidden, isPlainObject, notFound, upstream, validation } from './http';

/** Redes, número y mensajes de WhatsApp (ADR-041) */
export const SETTINGS_PATH = 'src/content/settings/contact.json';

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
  if (!parsed.ok) throw upstream(`${SETTINGS_PATH} no es válido`, parsed.errors);
  return { data: parsed.value, sha: file.sha, path: file.path };
}

export async function patchSettings(ctx: HandlerContext, body: unknown): Promise<SettingsWriteResult> {
  if (!canPerform(ctx.user.role, 'settings')) throw forbidden();
  if (!isPlainObject(body)) throw badRequest('El cuerpo debe ser un objeto');
  if (typeof body.sha !== 'string' || !body.sha.trim()) throw badRequest('Falta el sha actual del fichero en el cuerpo');
  const current = await getSettings(ctx);
  if (body.sha !== current.sha) throw conflict('La configuración de redes y WhatsApp cambió desde que la cargaste: recarga e inténtalo de nuevo');
  const r = applySettingsPatch(current.data, body as unknown as SettingsPatch, ctx.user.role);
  if (!r.ok) throw r.forbidden ? forbidden(r.errors[0]) : validation('La configuración de redes y WhatsApp no es válida', r.errors);
  if (!r.changes.length) return { ...current, commit: null };
  const message = commitMessage('actualizar', 'redes y WhatsApp', ctx.user.username, { changes: r.changes }, 'settings');
  const written = await ctx.store.write(SETTINGS_PATH, serializeJson(r.value), message, current.sha);
  return { data: r.value, sha: written.sha, path: SETTINGS_PATH, commit: written.commit };
}
```

```ts
// functions/api/admin/settings.ts
import { canPerform } from '../../../src/domain/adminPolicy';
import type { Data, Env } from './_lib/env';
import { githubStore } from './_lib/github';
import { forbidden, readJsonBody, respond } from './_lib/http';
import { getSettings, patchSettings } from './_lib/settings';

/**
 * GET   /api/admin/settings → SettingsEntry        (admin y editor)
 * PATCH /api/admin/settings SettingsPatch          (admin y editor; el número solo el admin, ADR-041)
 * Rol → cuerpo → almacén, como routes.ts (los handlers vuelven a comprobar el rol).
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
```

> Comprueba que `functions/api/admin/_middleware.ts` cubre cualquier ruta bajo `/api/admin`, con sesión y `Origin` + `Content-Type` en las escrituras (ADR-024): `grep -n "onRequest" functions/api/admin/_middleware.ts`. Si filtra rutas por lista, añade `/settings`.

- [ ] **Paso 4: comprobar que pasa**

Ejecuta: `npx vitest run tests/unit/admin-settings.test.ts tests/unit/admin-policy.test.ts && npm run check:functions`
Esperado: PASS, y `check:functions` sin errores.

- [ ] **Paso 5: commit**

```bash
git add src/domain/adminPolicy.ts src/domain/admin.ts functions/api/admin/_lib/settings.ts functions/api/admin/settings.ts tests/unit/admin-settings.test.ts tests/unit/admin-policy.test.ts
git commit -m "feat(admin): API de redes y WhatsApp; el número solo lo cambia el administrador (ADR-041)"
```

---

### Tarea 5: pestaña "Redes y WhatsApp" en el panel

**Ficheros:**
- Modificar: `src/services/admin/AdminApiClient.ts` (junto a `deployStatus`, línea ~115)
- Crear: `src/islands/admin/ContactPanel.tsx`
- Modificar: `src/islands/admin/context.ts:59` (`AdminTab`)
- Modificar: `src/islands/admin/AdminApp.tsx` (`tabTitle`, línea 44; `tabs`, 317; recuento, 375; buscador, 394; panel, 414)
- Modificar: `src/styles/admin.css`
- Test: `tests/e2e/admin.spec.ts`

- [ ] **Paso 1: escribir los e2e que fallan**

En `mockApi` de `tests/e2e/admin.spec.ts`, antes del `404` final:

```ts
    // Redes y WhatsApp (ADR-041)
    if (path === '/settings' && method === 'GET') return json(route, 200, settings);
    if (path === '/settings' && method === 'PATCH') {
      const b = body as SettingsPatch;
      if (b.sha !== settings.sha) return json(route, 409, { code: 'conflict', error: 'La configuración cambió' });
      if (opts.role !== 'admin' && b.whatsappNumber !== undefined && b.whatsappNumber !== settings.data.whatsappNumber)
        return json(route, 403, { code: 'forbidden', error: 'El número de WhatsApp solo lo cambia el administrador' });
      settings = { ...settings, sha: `${settings.sha}-new`, data: { social: { ...settings.data.social, ...b.social }, messages: { ...settings.data.messages, ...b.messages }, whatsappNumber: b.whatsappNumber ?? settings.data.whatsappNumber } };
      return json(route, 200, { ...settings, commit: commitOf('actualizar') });
    }
```

con, al principio de `mockApi`:

```ts
  let settings: SettingsEntry = { data: JSON.parse(readFileSync('src/content/settings/contact.json', 'utf8')), sha: 'sha-settings-1', path: 'src/content/settings/contact.json' };
```

e imports `import { readFileSync } from 'node:fs';` y `SettingsEntry, SettingsPatch` en el import de `../../src/domain/admin`.

Tests:

```ts
  test('editor: Redes y WhatsApp cambia una red y un mensaje; el número no se puede tocar (ADR-041)', async ({ page }) => {
    const { calls } = await mockApi(page, { role: 'editor' });
    await openAdmin(page);
    await page.getByRole('tab', { name: 'Redes y WhatsApp' }).click();
    const panel = page.locator('[data-admin-contact]');
    await expect(panel.locator('[data-contact="social.tiktok"]')).toHaveValue('https://www.tiktok.com/@raiden.peru');
    await expect(panel.locator('[data-contact="whatsappNumber"]')).toHaveAttribute('readonly', '');
    await expect(panel.locator('[data-contact="whatsappNumberRepeat"]')).toHaveCount(0);
    await panel.locator('[data-contact="social.tiktok"]').fill('https://www.tiktok.com/@raiden.oficial');
    await panel.locator('[data-contact="messages.orderGreeting"]').fill('Hola, quiero hacer este pedido:');
    await expect(panel.locator('[data-contact-preview="orderGreeting"]')).toContainText('Hola, quiero hacer este pedido:');
    await expect(panel.locator('[data-contact-preview="inquiry"]')).toContainText('Titan Rhino (Estándar)');
    const results = await new AxeBuilder({ page }).include('[data-admin-contact]').withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
    await panel.getByRole('button', { name: 'Guardar redes y WhatsApp' }).click();
    await expect(page.locator('[data-deploy-banner]')).toBeVisible();
    const patch = calls.find((c) => c.method === 'PATCH' && c.path === '/settings')!;
    expect(patch.body).toEqual({ sha: 'sha-settings-1', social: { tiktok: 'https://www.tiktok.com/@raiden.oficial' }, messages: { orderGreeting: 'Hola, quiero hacer este pedido:' } });
  });

  test('un emoji en un mensaje se avisa en llano y no se guarda (ADR-039, ADR-041)', async ({ page }) => {
    const { calls } = await mockApi(page, { role: 'editor' });
    await openAdmin(page);
    await page.getByRole('tab', { name: 'Redes y WhatsApp' }).click();
    const panel = page.locator('[data-admin-contact]');
    await panel.locator('[data-contact="messages.general"]').fill('Hola 👋 quiero asesoría');
    await expect(panel).toContainText('quita «👋», en WhatsApp Web los emojis y algunos símbolos se ven como «�»');
    await panel.getByRole('button', { name: 'Guardar redes y WhatsApp' }).click();
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
  });

  test('admin: cambiar el número exige escribirlo dos veces (ADR-041)', async ({ page }) => {
    const { calls } = await mockApi(page, { role: 'admin' });
    await openAdmin(page);
    await page.getByRole('tab', { name: 'Redes y WhatsApp' }).click();
    const panel = page.locator('[data-admin-contact]');
    await panel.locator('[data-contact="whatsappNumber"]').fill('51911111111');
    await panel.locator('[data-contact="whatsappNumberRepeat"]').fill('51911111112');
    await panel.getByRole('button', { name: 'Guardar redes y WhatsApp' }).click();
    await expect(panel).toContainText('Los dos números no coinciden');
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
    await panel.locator('[data-contact="whatsappNumberRepeat"]').fill('51911111111');
    await expect(panel.locator('[data-contact-test]')).toHaveAttribute('href', /phone=51911111111/);
    await panel.getByRole('button', { name: 'Guardar redes y WhatsApp' }).click();
    await expect(page.locator('[data-deploy-banner]')).toBeVisible();
    expect(calls.find((c) => c.method === 'PATCH' && c.path === '/settings')!.body).toEqual({ sha: 'sha-settings-1', whatsappNumber: '51911111111' });
  });
```

- [ ] **Paso 2: comprobar que fallan**

Ejecuta: `npm run build && npx playwright test tests/e2e/admin.spec.ts -g "Redes y WhatsApp|emoji en un mensaje|número exige"`
Esperado: FAIL, porque no existe la pestaña "Redes y WhatsApp".

- [ ] **Paso 3a: cliente de la API**

En `AdminApiClient.ts`, junto a `deployStatus` (con los tipos importados de `../../domain/admin`):

```ts
  /** GET /settings: redes, número y mensajes de WhatsApp (ADR-041) */
  settingsGet() {
    return this.request<SettingsEntry>('GET', '/settings');
  }

  /** PATCH /settings: solo lo que cambia; el número solo el administrador */
  settingsPatch(body: SettingsPatch) {
    return this.request<SettingsWriteResult>('PATCH', '/settings', body);
  }
```

(Respeta la forma de los demás métodos, con o sin `async` y tipos de retorno explícitos.)

- [ ] **Paso 3b: `ContactPanel.tsx`**

```tsx
// src/islands/admin/ContactPanel.tsx
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { SettingsEntry, SettingsPatch } from '../../domain/admin';
import { MESSAGE_KEYS, MESSAGE_LABEL, MODEL_PLACEHOLDER, SOCIAL_LABEL, SOCIAL_NETWORKS, parseContactSettings, phoneDisplay, type ContactSettings } from '../../domain/contactSettings';
import { buildUrl } from '../../services/whatsapp/WhatsAppMessageBuilder';
import { AdminApiError } from '../../services/admin/AdminApiClient';
import { safeHttpUrl, useAdmin } from './context';

/**
 * Pestaña "Redes y WhatsApp" (ADR-041): enlaces de redes y mensajes predefinidos (admin y editor) y
 * número de WhatsApp (solo admin, escrito dos veces). Envía PATCH /settings solo con lo que cambia.
 */
type Phase = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; entry: SettingsEntry };

export default function ContactPanel() {
  const { api, announce, notify, handleError, user } = useAdmin();
  const isAdmin = user.role === 'admin';
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [form, setForm] = useState<ContactSettings | null>(null);
  const [repeat, setRepeat] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const errorsRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setPhase({ kind: 'loading' });
    try {
      const entry = await api.settingsGet();
      setPhase({ kind: 'ready', entry });
      setForm(structuredClone(entry.data));
      setRepeat('');
    } catch (e) {
      setPhase({ kind: 'error', message: handleError(e) });
    }
  }, [api, handleError]);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (errors.length) errorsRef.current?.focus();
  }, [errors]);

  if (phase.kind === 'loading' || !form) return <p class="muted" role="status">Cargando redes y WhatsApp…</p>;
  if (phase.kind === 'error')
    return (
      <div class="adm-errors" role="alert">
        <p>{phase.message}</p>
        <button type="button" class="btn btn--secondary" onClick={() => void load()}>Reintentar</button>
      </div>
    );

  const saved = phase.entry.data;
  const live = parseContactSettings(form);
  const liveErrors = live.ok ? [] : live.errors;
  const numberChanged = form.whatsappNumber !== saved.whatsappNumber;

  const submit = async (e: Event) => {
    e.preventDefault();
    if (saving) return;
    const errs = [...liveErrors];
    if (isAdmin && numberChanged && repeat !== form.whatsappNumber) errs.push('Los dos números no coinciden');
    if (errs.length) return setErrors(errs);
    const patch: SettingsPatch = { sha: phase.entry.sha };
    const social = Object.fromEntries(SOCIAL_NETWORKS.filter((n) => form.social[n].trim() !== saved.social[n]).map((n) => [n, form.social[n].trim()]));
    const messages = Object.fromEntries(MESSAGE_KEYS.filter((k) => form.messages[k].trim() !== saved.messages[k]).map((k) => [k, form.messages[k].trim()]));
    if (Object.keys(social).length) patch.social = social;
    if (Object.keys(messages).length) patch.messages = messages;
    if (isAdmin && numberChanged) patch.whatsappNumber = form.whatsappNumber;
    if (Object.keys(patch).length === 1) return notify('Sin cambios: las redes y los mensajes ya eran esos');
    setSaving(true);
    setErrors([]);
    try {
      const result = await api.settingsPatch(patch);
      setPhase({ kind: 'ready', entry: result });
      setForm(structuredClone(result.data));
      setRepeat('');
      if (result.commit) announce(result.commit, 'Guardado: redes y WhatsApp. Publicando los cambios…');
      else notify('Sin cambios: las redes y los mensajes ya eran esos');
    } catch (err) {
      const msg = handleError(err);
      if (err instanceof AdminApiError && err.status === 409) {
        setErrors([msg, 'Se ha recargado la configuración actual: repite tus cambios.']);
        void load();
      } else setErrors(err instanceof AdminApiError && err.details.length ? [err.message, ...err.details] : [msg]);
    } finally {
      setSaving(false);
    }
  };

  const fieldError = (label: string) => liveErrors.find((m) => m.startsWith(`${label}:`));

  return (
    <form class="adm-form" onSubmit={submit} noValidate data-admin-contact>
      <fieldset class="adm-fieldset">
        <legend class="label">Redes sociales</legend>
        <p class="hint">Si dejas una vacía, esa red no aparece en la web.</p>
        {SOCIAL_NETWORKS.map((n) => {
          const href = safeHttpUrl(form.social[n]);
          const err = fieldError(SOCIAL_LABEL[n]);
          return (
            <div class="field adm-form__full" key={n}>
              <label class="label" for={`adm-social-${n}`}>{SOCIAL_LABEL[n]}</label>
              <div class="adm-inline">
                <input id={`adm-social-${n}`} class="input" type="url" inputMode="url" value={form.social[n]} onInput={(e) => setForm({ ...form, social: { ...form.social, [n]: (e.target as HTMLInputElement).value } })} aria-invalid={err ? true : undefined} aria-describedby={err ? `adm-social-${n}-e` : undefined} data-contact={`social.${n}`} />
                {href && !err && (
                  <a class="btn btn--ghost btn--sm" href={href} target="_blank" rel="noopener noreferrer">
                    Abrir<span class="visually-hidden"> {SOCIAL_LABEL[n]} (pestaña nueva)</span>
                  </a>
                )}
              </div>
              {err && <span class="hint adm-hint--error" id={`adm-social-${n}-e`}>{err.slice(err.indexOf(':') + 2)}</span>}
            </div>
          );
        })}
      </fieldset>

      <fieldset class="adm-fieldset">
        <legend class="label">Mensajes de WhatsApp</legend>
        <p class="hint">Sin emojis: en WhatsApp Web se ven como «�».</p>
        {MESSAGE_KEYS.map((k) => {
          const { label, where } = MESSAGE_LABEL[k];
          const err = fieldError(label);
          const preview = k === 'inquiry' ? form.messages[k].replace(MODEL_PLACEHOLDER, 'Titan Rhino (Estándar)') : form.messages[k];
          return (
            <div class="field adm-form__full" key={k}>
              <label class="label" for={`adm-msg-${k}`}>{label}</label>
              <span class="hint" id={`adm-msg-${k}-w`}>{where}</span>
              <textarea id={`adm-msg-${k}`} class="textarea" value={form.messages[k]} maxLength={600} onInput={(e) => setForm({ ...form, messages: { ...form.messages, [k]: (e.target as HTMLTextAreaElement).value } })} aria-invalid={err ? true : undefined} aria-describedby={`adm-msg-${k}-w${err ? ` adm-msg-${k}-e` : ''}`} data-contact={`messages.${k}`} />
              {err && <span class="hint adm-hint--error" id={`adm-msg-${k}-e`}>{err.slice(err.indexOf(':') + 2)}</span>}
              <p class="adm-wa-preview" data-contact-preview={k}>
                <span class="visually-hidden">Así llega: </span>
                {preview}
              </p>
            </div>
          );
        })}
      </fieldset>

      <fieldset class="adm-fieldset">
        <legend class="label">Número de WhatsApp</legend>
        <p class="hint">
          {isAdmin ? 'A este número llegan todos los pedidos y consultas de la web. Escríbelo dos veces para cambiarlo.' : `Los pedidos llegan al ${phoneDisplay(saved.whatsappNumber)}. Solo el administrador puede cambiarlo.`}
        </p>
        <label class="field" for="adm-wa-number">
          <span class="label">Número (51 + 9 cifras, sin espacios)</span>
          <input id="adm-wa-number" class="input" inputMode="numeric" value={form.whatsappNumber} readOnly={!isAdmin} onInput={(e) => setForm({ ...form, whatsappNumber: (e.target as HTMLInputElement).value.replace(/\D/g, '') })} data-contact="whatsappNumber" />
        </label>
        {isAdmin && numberChanged && (
          <label class="field" for="adm-wa-repeat">
            <span class="label">Repite el número</span>
            <input id="adm-wa-repeat" class="input" inputMode="numeric" value={repeat} onInput={(e) => setRepeat((e.target as HTMLInputElement).value.replace(/\D/g, ''))} data-contact="whatsappNumberRepeat" />
          </label>
        )}
        {live.ok && (
          <a class="btn btn--secondary btn--sm" href={buildUrl(form.whatsappNumber, form.messages.general)} target="_blank" rel="noopener noreferrer" data-contact-test>
            Probar enlace<span class="visually-hidden"> (abre WhatsApp en una pestaña nueva)</span>
          </a>
        )}
      </fieldset>

      {errors.length > 0 && (
        <div class="adm-errors" role="alert" tabIndex={-1} ref={errorsRef} data-admin-contact-errors>
          <strong>No se ha guardado:</strong>
          <ul>{errors.map((m, i) => <li key={i}>{m}</li>)}</ul>
        </div>
      )}
      <div class="adm-form__actions">
        <button type="submit" class="btn btn--primary" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar redes y WhatsApp'}
        </button>
      </div>
    </form>
  );
}
```

> Si la mezcla de `structuredClone` y `useCallback` no encaja con el resto del panel, sigue el patrón de `BlogPanel.tsx` (fase `loading`/`error`/`ready` y `useCallback` para `load`). `adm-hint--error` y `adm-inline` son clases nuevas; si el panel ya tiene una clase de texto de error o de fila en línea (`grep -n "error\|inline" src/styles/admin.css`), usa esa.

- [ ] **Paso 3c: pestaña**

`context.ts`:

```ts
export type AdminTab = 'products' | 'promociones' | 'repuestos' | 'blog' | 'contacto';
```

`AdminApp.tsx`:
- `tabTitle`: añade `contacto: 'Redes y WhatsApp'`.
- `const tabs: AdminTab[] = ['products', 'promociones', 'repuestos', 'blog', 'contacto'];`
- Recuento: `const n = k === 'blog' || k === 'contacto' ? null : entriesOf(k).length;`
- Buscador y "Nuevo…": `{tab !== 'blog' && tab !== 'contacto' && (`
- Panel: `{tab === 'blog' ? <BlogPanel /> : tab === 'contacto' ? <ContactPanel /> : (<CatalogTable … />)}`
- `import ContactPanel from './ContactPanel';`

`admin.css`:

```css
/* Redes y WhatsApp (ADR-041) */
.adm-inline { display: flex; gap: var(--s-2); align-items: center; }
.adm-inline > .input { flex: 1; }
.adm-hint--error { color: var(--danger); }
.adm-wa-preview { white-space: pre-line; margin: var(--s-2) 0 0; padding: var(--s-2) var(--s-3); border-radius: var(--r-md); background: var(--bg-sunken); font-size: 0.95em; }
```

(`--bg-sunken` existe en `src/styles/tokens.css`; comprobado al escribir el plan.)

- [ ] **Paso 4: comprobar que pasa**

Ejecuta: `npm run check && npm run build && npx playwright test tests/e2e/admin.spec.ts`
Esperado: PASS el fichero entero, también la navegación con flechas entre pestañas (ahora son cinco).

- [ ] **Paso 5: commit**

```bash
git add src/services/admin/AdminApiClient.ts src/islands/admin src/styles/admin.css tests/e2e/admin.spec.ts
git commit -m "feat(admin): pestaña Redes y WhatsApp (ADR-041)"
```

---

### Tarea 6: ADR-041, documentación y verificación completa

**Ficheros:**
- Modificar: `docs/21-decisions.md`, `docs/24-guia-administrador.md`, `docs/19-deployment.md` (líneas 43 y 119), `docs/13-cloudflare.md` (líneas 45 y 177)

- [ ] **Paso 1: ADR-041**

```markdown
## ADR-041 — Redes sociales, número y mensajes de WhatsApp desde el panel

**Fecha:** 2026-11-29 · **Estado:** aceptada

**Contexto.** Las redes, el número y los mensajes estaban en el código (`site.ts`, `WhatsAppMessageBuilder`), el número podía venir además de `PUBLIC_WHATSAPP_NUMBER` y las redes aún apuntaban a EG Motors. Diego quiere poder editarlos desde el panel.

**Decisión.**
- **Fuente única:** `src/content/settings/contact.json`, validado por `parseContactSettings` (puro, sin zod).
- `site.ts` lo importa: un dato mal formado rompe el build. `phoneDisplay` se calcula del número.
- Se retira `PUBLIC_WHATSAPP_NUMBER`. Las previews de Cloudflare usan también el número real.
- **Panel, pestaña "Redes y WhatsApp":**
  - redes y mensajes: admin y editor;
  - número: solo el admin, escrito dos veces, con "Probar enlace". El servidor responde 403 si el editor lo intenta, y la operación nueva `settings` es de los dos roles.
- **Validación de los mensajes:** sin emojis (bloquea el guardado, ADR-039) y con `{modelo}` en la consulta.
- **Commit:** `chore(settings): actualizar redes y WhatsApp por <usuario>`.
- **Guardarraíl de la CI:** el número solo puede vivir en `contact.json`.
- **Redes iniciales:** tiktok.com/@raiden.peru, instagram.com/raiden.peru y facebook.com/RaidenPeruOficial.

**Consecuencias.** WhatsAppMessageBuilder sigue siendo el único que monta mensajes; ahora toma los textos de `site.messages`. **Antes de desplegar**, Diego borra `PUBLIC_WHATSAPP_NUMBER` de Cloudflare Pages (Production y Preview), o comprueba que no existe, porque ya no se lee.
```

- [ ] **Paso 2: guía y despliegue**

En `docs/24-guia-administrador.md`, sección nueva tras la 4d (o tras la 4c, si el plan A no está hecho):

```markdown
## 4e. Redes sociales y WhatsApp (administrador y editor)

En la pestaña **Redes y WhatsApp**:

- **Redes sociales:** el enlace completo de TikTok, Instagram, Facebook y YouTube. **Abrir** te lleva al perfil para comprobarlo. Si dejas una vacía, desaparece de la web.
- **Mensajes de WhatsApp:** el texto con el que llega cada tipo de mensaje (asesoría, consulta de un modelo, pedido del carrito, soporte). Debajo ves cómo llegará. En **Consulta de un modelo** deja `{modelo}`: se cambia solo por el nombre y la versión. **Sin emojis**: en WhatsApp Web se ven como «�» y el panel no deja guardarlos.
- **Número de WhatsApp (solo administrador):** a ese número llegan todos los pedidos. Para cambiarlo, escríbelo dos veces y pulsa **Probar enlace** antes de guardar. El editor lo ve, pero no puede cambiarlo.

Pulsa **Guardar redes y WhatsApp**. La web se actualiza en unos minutos.
```

En `docs/19-deployment.md` y `docs/13-cloudflare.md`, borra las filas y menciones de `PUBLIC_WHATSAPP_NUMBER` (incluida la casilla de la checklist de la línea 177) y añade: "El número de WhatsApp se cambia en el panel (`src/content/settings/contact.json`, ADR-041); `PUBLIC_WHATSAPP_NUMBER` ya no se usa: bórrala de Cloudflare si existe". En la fila de errores de `docs/19` (línea 119), "Enlace WhatsApp abre número incorrecto" pasa a "Revisar el número en el panel → Redes y WhatsApp".

- [ ] **Paso 3: verificación completa**

Ejecuta: `npm run check && npm run check:functions && npm run build && npm test && npx playwright test`
Esperado: todo en verde. El build termina con "✓ CSP…" porque no se tocan `<script>` de `.astro`. Si `WhatsAppLink.astro` tuviera un `<script>` inline, actualiza su hash en `public/_headers` y `vercel.json`.

Repite el guardarraíl de la CI en local (comando de la tarea 2) y comprueba en `dist` que el pie y `/contacto` enlazan a las redes nuevas: `grep -o 'raiden.peru' dist/index.html | head -2`.

- [ ] **Paso 4: commit**

```bash
git add docs/21-decisions.md docs/24-guia-administrador.md docs/19-deployment.md docs/13-cloudflare.md
git commit -m "docs: ADR-041, guía de Redes y WhatsApp y retirada de PUBLIC_WHATSAPP_NUMBER"
```

---

## Autorrevisión (hecha al escribir el plan)

- **Spec B.1, la fuente única:** tareas 1 y 2. **B.2, los mensajes:** tarea 3. **B.3, el panel y la API:** tareas 4 y 5. **Tests de B:** tareas 1-5. **Documentación:** tarea 6.
- **Desviaciones explicadas arriba:** emojis bloqueantes y sin validación duplicada en `validate-content.mjs`.
- **Nombres coherentes en todas las tareas:** `ContactSettings`, `SettingsPatch`, `SettingsEntry`, `SettingsWriteResult`, `parseContactSettings`, `applySettingsPatch`, `contactChanges`, `phoneDisplay`, `hasEmoji`, `MODEL_PLACEHOLDER`, `SOCIAL_NETWORKS`, `MESSAGE_KEYS`, `SOCIAL_LABEL`, `MESSAGE_LABEL`, `SETTINGS_PATH`, `getSettings`, `patchSettings`, `settingsGet`, `settingsPatch`, `GENERAL_MESSAGE`.
- **Acción de Diego fuera del código:** borrar `PUBLIC_WHATSAPP_NUMBER` en Cloudflare Pages antes del despliegue (ADR-041).
