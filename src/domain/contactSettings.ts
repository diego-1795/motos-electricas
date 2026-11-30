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
/**
 * Caracteres de control e invisibles de dirección; se admiten tabulador y saltos de línea (los mensajes
 * pueden tener varias líneas). Misma regla que HIDDEN en textsEdit.ts.
 */
const HIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/;
const WHATSAPP_RE = /^519\d{8}$/;
/**
 * Emojis y lo que los compone (selector de variante, tecla) más cualquier carácter fuera del plano básico
 * (banderas, tonos de piel, letras "decoradas"): WhatsApp Web los muestra como "�" (ADR-028, ADR-039).
 */
const EMOJI = /[\p{Extended_Pictographic}️⃣\u{10000}-\u{10FFFF}]/u;
/** Mensaje de varias líneas: CRLF → LF y sin espacios en los extremos */
const block = (s: string) => s.replace(/\r\n?/g, '\n').trim();
const countOf = (s: string, sub: string) => s.split(sub).length - 1;

export const hasEmoji = (s: string): boolean => EMOJI.test(s);

/** "51XXXXXXXXX" → "+51 XXX XXX XXX". Lo que no tenga esa forma se devuelve sin tocar. */
export const phoneDisplay = (n: string): string =>
  /^51\d{9}$/.test(n) ? `+${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5, 8)} ${n.slice(8)}` : n;

function socialOk(url: string, network: SocialNetwork): boolean {
  if (!url) return true;
  if (HIDDEN.test(url)) return false;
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
      const raw = messages[k];
      const v = typeof raw === 'string' ? block(raw) : '';
      const label = MESSAGE_LABEL[k].label;
      if (!v) errors.push(`${label}: es obligatorio`);
      else if (v.length > MAX_MESSAGE) errors.push(`${label}: máximo ${MAX_MESSAGE} caracteres`);
      else if (HIDDEN.test(raw as string)) errors.push(`${label}: tiene caracteres no permitidos`);
      else if (hasEmoji(v)) errors.push(`${label}: quita los emojis, en WhatsApp Web se ven como «�»`);
      else if (k === 'inquiry' && countOf(v, MODEL_PLACEHOLDER) !== 1) errors.push(`${label}: tiene que llevar ${MODEL_PLACEHOLDER} una vez`);
      else if (k !== 'inquiry' && v.includes(MODEL_PLACEHOLDER)) errors.push(`${label}: ${MODEL_PLACEHOLDER} solo se rellena en «${MESSAGE_LABEL.inquiry.label}»; quítalo de aquí`);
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
  // Un tipo raro (número, null) es un error de forma, no un intento de cambiar el número: 400, no 403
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
