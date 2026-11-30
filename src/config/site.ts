import contactRaw from '../content/settings/contact.json';
import { parseContactSettings, phoneDisplay } from '../domain/contactSettings';

/** Redes, número y mensajes de WhatsApp: se editan desde el panel (ADR-041). Un dato mal formado rompe el build. */
const contact = (() => {
  const r = parseContactSettings(contactRaw);
  if (!r.ok) throw new Error(`src/content/settings/contact.json no es válido:\n- ${r.errors.join('\n- ')}`);
  return r.value;
})();

/**
 * Configuración centralizada del sitio.
 * Única fuente de verdad para marca, contacto y parámetros comerciales. Redes, número de WhatsApp y
 * mensajes predefinidos salen de src/content/settings/contact.json (ADR-041).
 * Nunca hardcodear estos valores en componentes.
 */
export const site = {
  name: 'Raiden',
  tagline: 'The Future of Power',
  description:
    'Bicimotos y trimotos eléctricas en Lima, Perú. Descubre tu instinto RAIDEN: Golden Eagle, Royal Tiger, Vortex Kobra y Titan Rhino. Repuestos, servicio técnico y asesoría por WhatsApp.',
  /** Empresa titular (distribuidor oficial) */
  legalName: 'EG Motors SAC',
  ruc: '20615247384',
  address: 'Calle Omega con Pj 48, Bocanegra, Callao',
  mapsUrl: 'https://maps.app.goo.gl/x3R1hTben769u2PX7',
  hours: 'Lunes a domingo: 10:00 a. m. – 8:00 p. m.',
  /** Número visible (formato humano), calculado del de WhatsApp */
  phoneDisplay: phoneDisplay(contact.whatsappNumber),
  url: import.meta.env.PUBLIC_SITE_URL ?? 'https://raiden.example.com',
  locale: 'es-PE',
  lang: 'es',
  currency: 'PEN',
  country: 'PE',
  /** Número en formato internacional sin "+" (51 + 9 cifras); se cambia en el panel, solo el administrador */
  whatsappNumber: contact.whatsappNumber,
  contactEmail: (import.meta.env.PUBLIC_CONTACT_EMAIL as string | undefined) ?? 'raiden.peru@gmail.com',
  social: contact.social,
  /** Mensajes predefinidos de WhatsApp (sin emojis, ADR-039); solo los usa WhatsAppMessageBuilder */
  messages: contact.messages,
  /**
   * Garantía comercial de la gama (meses, motor y batería; cliente 2026-11-04).
   * Las fichas llevan su propio `specs.warrantyMonths`; un test comprueba que coinciden.
   */
  warrantyMonths: 6,
  /**
   * Umbrales de "¡Últimas unidades!" (ADR-035). Motos: caras y de poca rotación, 2 ya es poco.
   * Repuestos: baratos y de más rotación, 5 o menos. 0 unidades = Agotado.
   */
  stock: { lowProducts: 2, lowParts: 5 },
  /**
   * Fecha (ISO) del lanzamiento del canal de video anunciado por el cliente. Las fichas sin `videoUrl`
   * la muestran como "Lanzamiento oficial el …" hasta ese día y "Próximamente" después (sin fechas caducadas a mano).
   */
  videoLaunchDate: '2026-12-01',
  /** Máximo de modelos en el comparador */
  compareLimit: 3,
  /** Máximo de unidades por línea de carrito */
  maxQtyPerLine: 10,
  /** Versión del esquema de carrito persistido (invalida datos antiguos) */
  cartStorageKey: 'raiden:cart:v1',
  compareStorageKey: 'raiden:compare:v1',
} as const;

export type SiteConfig = typeof site;
