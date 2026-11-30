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
/** Posición de cada red en la web (pie y /contacto): el orden de siempre y YouTube al final. Record: TypeScript exige todas. */
const SOCIAL_ORDER: Record<SocialNetwork, number> = { instagram: 0, facebook: 1, tiktok: 2, youtube: 3 };

export interface SocialLink {
  network: SocialNetwork;
  label: string;
  url: string;
}

/** Redes que se pintan en la web, en su orden; las que se dejan vacías no aparecen */
export const socialLinks = (social: Record<SocialNetwork, string>): SocialLink[] =>
  [...SOCIAL_NETWORKS]
    .sort((a, b) => SOCIAL_ORDER[a] - SOCIAL_ORDER[b])
    .filter((n) => social[n])
    .map((n) => ({ network: n, label: SOCIAL_LABEL[n], url: social[n] }));
const SOCIAL_HOSTS: Record<SocialNetwork, string[]> = { tiktok: ['tiktok.com'], instagram: ['instagram.com'], facebook: ['facebook.com'], youtube: ['youtube.com', 'youtu.be'] };

export const MESSAGE_LABEL: Record<MessageKey, { label: string; where: string }> = {
  general: { label: 'Asesoría general', where: 'Botón flotante de WhatsApp y botones de asesoría.' },
  inquiry: { label: 'Consulta de un modelo', where: 'Botón "Consultar por WhatsApp" de cada moto. {modelo} se cambia solo por el nombre y la versión.' },
  orderGreeting: { label: 'Pedido: saludo', where: 'Primera línea del pedido que se envía desde el carrito.' },
  orderClosing: { label: 'Pedido: cierre', where: 'Última línea del pedido del carrito.' },
  support: { label: 'Soporte técnico', where: 'Botones de servicio técnico y de la portada.' },
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/**
 * Caracteres de control, invisibles de dirección y de ancho cero (incluido el guion blando); se admiten
 * tabulador y saltos de línea (los mensajes pueden tener varias líneas). Misma regla que HIDDEN en textsEdit.ts.
 */
const HIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/;
const WHATSAPP_RE = /^519\d{8}$/;
/**
 * Emojis y lo que los compone (selector de variante, tecla) más cualquier carácter fuera del plano básico
 * (banderas, tonos de piel, letras "decoradas"): WhatsApp Web los muestra como "�" (ADR-028, ADR-039).
 */
const EMOJI = /[\p{Extended_Pictographic}\uFE0F\u20E3\u{10000}-\u{10FFFF}]/u;
/** {modelo} con cualquier mayúscula o espacio: en la consulta se exige la forma exacta, que es la que sustituye el builder */
const PLACEHOLDER_LIKE = /\{\s*modelo\s*\}/gi;
const MAX_NAMED = 5;
/** Mensaje de varias líneas: CRLF → LF y sin espacios en los extremos */
const block = (s: string) => s.replace(/\r\n?/g, '\n').trim();

export const hasEmoji = (s: string): boolean => EMOJI.test(s);

/** Caracteres "visibles" (grafemas), para que 👋🏻 o 🇵🇪 se nombren enteros */
function graphemes(s: string): string[] {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    return Array.from(new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(s), (x) => x.segment);
  }
  return Array.from(s);
}

/** Los emojis y símbolos que WhatsApp Web rompe, sin repetir y en orden de aparición */
export const emojisIn = (s: string): string[] => [...new Set(graphemes(s).filter(hasEmoji))];

function emojiError(label: string, v: string): string {
  const named = emojisIn(v).slice(0, MAX_NAMED).map((c) => `«${c}»`);
  const list = named.length > 1 ? `${named.slice(0, -1).join(', ')} y ${named[named.length - 1]}` : (named[0] ?? 'los emojis');
  return `${label}: quita ${list}, en WhatsApp Web los emojis y algunos símbolos se ven como «�»`;
}

/** "51XXXXXXXXX" → "+51 XXX XXX XXX". Lo que no tenga esa forma se devuelve sin tocar. */
export const phoneDisplay = (n: string): string =>
  /^51\d{9}$/.test(n) ? `+${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5, 8)} ${n.slice(8)}` : n;

/**
 * Enlace de una red ya normalizado (`u.href`), '' si se deja vacía, o null si no vale. Exige "https://"
 * escrito (`https:tiktok.com/x` lo acepta URL, pero un `<a href>` lo trata como relativo), sin usuario,
 * contraseña ni puerto, y el dominio de esa red o un subdominio suyo.
 */
function socialHref(url: string, network: SocialNetwork): string | null {
  if (!url) return '';
  if (HIDDEN.test(url) || !/^https:\/\//i.test(url)) return null;
  try {
    const u = new URL(url);
    const ok =
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      !u.port &&
      SOCIAL_HOSTS[network].some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
    return ok ? u.href : null;
  } catch {
    return null;
  }
}

export function parseContactSettings(raw: unknown): { ok: true; value: ContactSettings } | { ok: false; errors: string[] } {
  if (!isObj(raw)) return { ok: false, errors: ['La configuración de contacto debe ser un objeto'] };
  const errors = Object.keys(raw).filter((k) => !['social', 'whatsappNumber', 'messages'].includes(k)).map((k) => `campo no permitido: ${k}`);
  const social = raw.social;
  const hrefs: Partial<Record<SocialNetwork, string>> = {};
  if (!isObj(social)) errors.push('social debe ser un objeto red → enlace');
  else {
    for (const k of Object.keys(social)) if (!(SOCIAL_NETWORKS as readonly string[]).includes(k)) errors.push(`red desconocida: ${k}`);
    for (const n of SOCIAL_NETWORKS) {
      const v = social[n];
      const href = typeof v === 'string' ? socialHref(v.trim(), n) : null;
      if (href === null) errors.push(`${SOCIAL_LABEL[n]}: pon el enlace completo del perfil (https://www.${SOCIAL_HOSTS[n][0]}/…)`);
      else hrefs[n] = href;
    }
  }
  if (typeof raw.whatsappNumber !== 'string' || !WHATSAPP_RE.test(raw.whatsappNumber)) errors.push('Número de WhatsApp: 51 seguido de un móvil de 9 cifras que empieza por 9, sin espacios ni "+"');
  const messages = raw.messages;
  if (!isObj(messages)) errors.push('messages debe ser un objeto');
  else {
    for (const k of Object.keys(messages)) if (!(MESSAGE_KEYS as readonly string[]).includes(k)) errors.push(`mensaje desconocido: ${k}`);
    for (const k of MESSAGE_KEYS) {
      const raw = messages[k];
      const v = typeof raw === 'string' ? block(raw) : '';
      const label = MESSAGE_LABEL[k].label;
      if (!v) errors.push(`${label}: es obligatorio`);
      else if (v.length > MAX_MESSAGE) errors.push(`${label}: máximo ${MAX_MESSAGE} caracteres`);
      // Emojis antes que invisibles: el unidor de ancho cero de 👨\u200D👩\u200D👧 se explica mejor como emoji
      else if (hasEmoji(v)) errors.push(emojiError(label, v));
      else if (HIDDEN.test(raw as string)) errors.push(`${label}: tiene caracteres no permitidos`);
      else {
        const found = v.match(PLACEHOLDER_LIKE) ?? [];
        if (k === 'inquiry' && (found.length !== 1 || found[0] !== MODEL_PLACEHOLDER)) errors.push(`${label}: tiene que llevar ${MODEL_PLACEHOLDER} una vez`);
        else if (k !== 'inquiry' && found.length) errors.push(`${label}: ${MODEL_PLACEHOLDER} solo se rellena en «${MESSAGE_LABEL.inquiry.label}»; quítalo de aquí`);
      }
    }
  }
  if (errors.length) return { ok: false, errors };
  const m = messages as Record<MessageKey, string>;
  return {
    ok: true,
    value: {
      social: hrefs as Record<SocialNetwork, string>,
      whatsappNumber: raw.whatsappNumber as string,
      messages: Object.fromEntries(MESSAGE_KEYS.map((k) => [k, block(m[k])])) as Record<MessageKey, string>,
    },
  };
}

/** Qué cambia, para el cuerpo del commit. Recibe configuraciones ya validadas. */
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
  if (!isObj(patch)) return { ok: false, errors: ['La petición debe ser un objeto'] };
  const unknown = Object.keys(patch).filter((k) => !PATCH_KEYS.has(k));
  if (unknown.length) return { ok: false, errors: unknown.map((k) => `campo no permitido en PATCH: ${k}`) };
  if (patch.social !== undefined && !isObj(patch.social)) return { ok: false, errors: ['social debe ser un objeto'] };
  if (patch.messages !== undefined && !isObj(patch.messages)) return { ok: false, errors: ['messages debe ser un objeto'] };
  // Un tipo raro (número, null) es un error de datos, no un intento de cambiar el número: 422, no 403
  if (patch.whatsappNumber !== undefined && typeof patch.whatsappNumber !== 'string') return { ok: false, errors: ['Número de WhatsApp: tiene que ser texto'] };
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
