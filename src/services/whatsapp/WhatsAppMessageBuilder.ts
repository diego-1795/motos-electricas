import type { Cart, CartItem, WhatsAppRequest } from '../../domain/types';
import { cartTotal } from '../../domain/cart';
import { formatMoney } from '../../domain/money';
import { fillModel } from '../../domain/contactSettings';
import { site } from '../../config/site';

/**
 * Único punto del sistema que construye mensajes y enlaces de WhatsApp.
 * Los componentes NUNCA montan el texto ni el número por su cuenta.
 * Los textos predefinidos (asesoría, consulta, pedido y soporte) salen de site.messages, es decir, de
 * src/content/settings/contact.json, que se edita desde el panel (ADR-041); este sigue siendo el único sitio que los monta.
 */

export interface WhatsAppBuilderOptions {
  /** Número internacional sin "+" */
  phone: string;
  greeting?: string;
  closing?: string;
}

/*
 * Sin emojis (ADR-039): WhatsApp Web los muestra como "�" aunque el enlace los lleve bien
 * codificados. Un test (`whatsapp-no-emoji.test.ts`) impide volver a meterlos, y el panel no deja guardarlos.
 */
const DEFAULT_GREETING = site.messages.orderGreeting;
const DEFAULT_CLOSING = site.messages.orderClosing;

/** Evita que el usuario inyecte saltos o marcado raro en las notas */
export function sanitizeNotes(notes: string): string {
  return notes
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
    .replace(/\s*\n\s*/g, ' ')
    .trim()
    .slice(0, 500);
}

export function formatItem(item: CartItem): string {
  const lines = [`• ${item.name}`];
  if (item.variantName) lines.push(`Variante: ${item.variantName}`);
  if (item.colorName) lines.push(`Color: ${item.colorName}`);
  lines.push(`Cantidad: ${item.quantity}`);
  return lines.join('\n');
}

export function buildMessage(cart: Cart, opts: Pick<WhatsAppBuilderOptions, 'greeting' | 'closing'> = {}): string {
  const blocks: string[] = [opts.greeting ?? DEFAULT_GREETING];
  const products = cart.items.filter((i) => i.kind === 'product');
  const accessories = cart.items.filter((i) => i.kind === 'accessory');
  for (const i of [...products, ...accessories]) blocks.push(formatItem(i));
  blocks.push(`Total estimado: ${formatMoney(cartTotal(cart))}`);
  const notes = sanitizeNotes(cart.notes ?? '');
  if (notes) blocks.push(`Notas: ${notes}`);
  blocks.push(opts.closing ?? DEFAULT_CLOSING);
  return blocks.join('\n\n');
}

/**
 * Mensaje corto para "Consultar por WhatsApp" desde una ficha de producto ({modelo} → "Nombre (Versión)"). La regla está
 * en fillModel, la misma que usa la vista previa del panel.
 */
export function buildInquiryMessage(productName: string, variantName?: string): string {
  return fillModel(site.messages.inquiry, productName, variantName);
}

/* ---------- Formulario de contacto (sin backend) ---------- */

export type ContactSubject = 'Compra' | 'Servicio técnico' | 'Repuestos' | 'Otro';
export const CONTACT_SUBJECTS: ContactSubject[] = ['Compra', 'Servicio técnico', 'Repuestos', 'Otro'];

export interface ContactFormData {
  name: string;
  phone: string;
  subject: ContactSubject;
  message: string;
}

/** Limpia un campo libre de una sola línea (nombre, teléfono) */
function cleanLine(s: string, max: number): string {
  return s
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/**
 * Mensaje del formulario de /contacto. Mismo texto para WhatsApp y para mailto;
 * nunca se almacena: el usuario lo envía desde su propia app.
 */
export function buildContactMessage(d: ContactFormData): string {
  const subject = CONTACT_SUBJECTS.includes(d.subject) ? d.subject : 'Otro';
  const lines = [`Hola, soy ${cleanLine(d.name, 80) || 'un cliente'} y escribo desde la web.`, `Asunto: ${subject}`];
  const phone = cleanLine(d.phone, 24);
  if (phone) lines.push(`Teléfono: ${phone}`);
  const msg = sanitizeNotes(d.message);
  if (msg) lines.push(`Mensaje: ${msg}`);
  return lines.join('\n');
}

/** Mensaje de soporte para /servicio-tecnico (campos a rellenar por el cliente) */
export const SUPPORT_MESSAGE = site.messages.support;

/** Asesoría general: botón flotante y botones sin mensaje propio */
export const GENERAL_MESSAGE = site.messages.general;

export function buildMailto(email: string, subject: string, body: string): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * Enlace directo a api.whatsapp.com/send (ADR-028). No se usa wa.me: su redirección a
 * api.whatsapp.com vuelve a codificar el texto y cambia cada emoji fuera del plano básico
 * fuera del plano básico por "�" (U+FFFD); comprobado el 2026-11-24. api.whatsapp.com abre igual la app,
 * WhatsApp Desktop o WhatsApp Web según el dispositivo.
 */
export const WHATSAPP_SEND_URL = 'https://api.whatsapp.com/send';

export function buildUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  return `${WHATSAPP_SEND_URL}?phone=${digits}&text=${encodeURIComponent(message)}`;
}

export function buildRequest(cart: Cart, opts: WhatsAppBuilderOptions): WhatsAppRequest {
  const message = buildMessage(cart, opts);
  return { phone: opts.phone, message, url: buildUrl(opts.phone, message) };
}
