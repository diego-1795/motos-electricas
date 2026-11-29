import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  SUPPORT_MESSAGE,
  buildContactMessage,
  buildInquiryMessage,
  buildMessage,
} from '../../src/services/whatsapp/WhatsAppMessageBuilder';
import { addItem, emptyCart } from '../../src/domain/cart';
import { bikeItem, partItem } from './fixtures';

/**
 * WhatsApp Web (Chrome, comprobado el 2026-11-29) muestra los emojis como "�" aunque el enlace
 * los lleve bien codificados (ADR-028 bis). Los mensajes predefinidos van sin emojis.
 */
const PICTO = /\p{Extended_Pictographic}/u;

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? filesUnder(p) : /\.(astro|tsx?)$/.test(name) ? [p] : [];
  });
}

describe('mensajes de WhatsApp sin emojis', () => {
  it('el pedido del carrito, la consulta, el contacto y el soporte no llevan emojis', () => {
    let cart = addItem(emptyCart(), bikeItem({ quantity: 1 }), 10);
    for (const name of ['Batería 48V 20Ah', 'Casco integral', 'Cargador 48V', 'Baúl trasero', 'Alarma 350W', 'Motor 350 W']) {
      cart = addItem(cart, partItem(name.toLowerCase().replace(/\W+/g, '-'), name, 1000), 10);
    }
    const messages = [
      buildMessage({ ...cart, notes: 'Entrega en Lima' }),
      buildInquiryMessage('Golden Eagle', 'Premium'),
      buildContactMessage({ name: 'Ana', phone: '900000000', subject: 'Compra', message: 'Hola' }),
      SUPPORT_MESSAGE,
    ];
    for (const m of messages) expect(m, m).not.toMatch(PICTO);
  });

  it('ningún mensaje escrito en páginas o componentes ("Hola …") lleva emojis', () => {
    const offenders = filesUnder('src')
      .flatMap((f) => readFileSync(f, 'utf8').split('\n').map((line, i) => ({ f, i: i + 1, line })))
      .filter(({ line }) => /Hola/.test(line) && PICTO.test(line))
      .map(({ f, i, line }) => `${f}:${i}: ${line.trim()}`);
    expect(offenders).toEqual([]);
  });
});
