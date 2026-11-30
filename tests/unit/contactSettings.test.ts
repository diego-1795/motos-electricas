import { describe, it, expect } from 'vitest';
import { applySettingsPatch, contactChanges, hasEmoji, parseContactSettings, phoneDisplay, type ContactSettings } from '../../src/domain/contactSettings';

/* Números ficticios: nunca el real del negocio (que vive en src/content/settings/contact.json) */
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
  it('redes: rechaza invisibles de dirección, tipos raros y redes desconocidas', () => {
    expect(errorsOf({ ...ok(), social: { ...ok().social, tiktok: 'https://www.tiktok.com/@ra‮iden' } })).toHaveLength(1);
    expect(errorsOf({ ...ok(), social: { ...ok().social, tiktok: 3 } })).toHaveLength(1);
    expect(errorsOf({ ...ok(), social: { ...ok().social, tiktok: null } })).toHaveLength(1);
    expect(errorsOf({ ...ok(), social: { ...ok().social, x: '' } })).toEqual(['red desconocida: x']);
  });
  it('número: 51 + móvil de 9 cifras que empieza por 9', () => {
    for (const n of ['51800000000', '5190000000', '+51900000000', '34900000000', ' 51900000000', 51900000000]) expect(errorsOf({ ...ok(), whatsappNumber: n }), String(n)).toHaveLength(1);
  });
  it('mensajes: obligatorios, máximo 500, sin emojis y {modelo} una vez en la consulta', () => {
    const m = ok().messages;
    expect(errorsOf({ ...ok(), messages: { ...m, general: '  ' } })).toEqual(['Asesoría general: es obligatorio']);
    expect(errorsOf({ ...ok(), messages: { ...m, support: 'x'.repeat(501) } })).toEqual(['Soporte técnico: máximo 500 caracteres']);
    expect(errorsOf({ ...ok(), messages: { ...m, support: 'x'.repeat(500) } })).toEqual([]);
    expect(errorsOf({ ...ok(), messages: { ...m, general: 'Hola 👋' } })).toEqual(['Asesoría general: quita los emojis, en WhatsApp Web se ven como «�»']);
    expect(errorsOf({ ...ok(), messages: { ...m, inquiry: 'Hola' } })).toEqual(['Consulta de un modelo: tiene que llevar {modelo} una vez']);
    expect(errorsOf({ ...ok(), messages: { ...m, inquiry: '{modelo} y {modelo}' } })).toHaveLength(1);
    expect(errorsOf({ ...ok(), messages: { ...m, inquiry: 'Hola, me interesa el {Modelo}' } })).toHaveLength(1);
  });
  it('mensajes: {modelo} solo vale en la consulta (en los demás llegaría tal cual al cliente)', () => {
    const m = ok().messages;
    expect(errorsOf({ ...ok(), messages: { ...m, general: 'Hola, me interesa el {modelo}' } })).toEqual(['Asesoría general: {modelo} solo se rellena en «Consulta de un modelo»; quítalo de aquí']);
  });
  it('mensajes: admiten saltos de línea y tabulador; normaliza CRLF y recorta', () => {
    const m = ok().messages;
    const r = parseContactSettings({ ...ok(), messages: { ...m, support: '  Hola,\r\nModelo:\t___\n\nProblema: ___  ' } });
    expect(r.ok && r.value.messages.support).toBe('Hola,\nModelo:\t___\n\nProblema: ___');
  });
  it('mensajes: rechaza caracteres de control e invisibles de dirección', () => {
    const m = ok().messages;
    for (const bad of ['Hola\u0000', 'Hola\u0007', 'Hola\u000B', 'Hola\u007F', 'Hola ‮abc', 'Hola ⁦abc']) {
      expect(errorsOf({ ...ok(), messages: { ...m, general: bad } }), JSON.stringify(bad)).toEqual(['Asesoría general: tiene caracteres no permitidos']);
    }
  });
  it('rechaza claves desconocidas y formas incorrectas', () => {
    expect(errorsOf('x')).toEqual(['La configuración de contacto debe ser un objeto']);
    expect(errorsOf(null)).toEqual(['La configuración de contacto debe ser un objeto']);
    expect(errorsOf({ ...ok(), extra: 1 })).toEqual(['campo no permitido: extra']);
    expect(errorsOf({ ...ok(), messages: { ...ok().messages, otro: 'x' } })).toEqual(['mensaje desconocido: otro']);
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
  it('tipos raros en el PATCH → error de validación, nunca excepción ni 403', () => {
    for (const patch of [null, 'x', [], { sha: 's', social: [] }, { sha: 's', messages: 'x' }]) {
      const r = applySettingsPatch(ok(), patch as never, 'admin');
      expect(r.ok, JSON.stringify(patch)).toBe(false);
    }
    for (const v of [3, null, true, {}]) {
      const r = applySettingsPatch(ok(), { sha: 's', social: { tiktok: v } } as never, 'editor');
      expect(r, String(v)).toEqual({ ok: false, errors: ['TikTok: pon el enlace completo del perfil (https://www.tiktok.com/…)'] });
    }
    const m = applySettingsPatch(ok(), { sha: 's', messages: { general: 5 } } as never, 'editor');
    expect(m).toEqual({ ok: false, errors: ['Asesoría general: es obligatorio'] });
    for (const v of [51911111111, null]) {
      const r = applySettingsPatch(ok(), { sha: 's', whatsappNumber: v } as never, 'editor');
      expect(r.ok, String(v)).toBe(false);
      expect(!r.ok && r.forbidden, String(v)).toBeFalsy();
    }
  });
});

describe('ayudas', () => {
  it('phoneDisplay y hasEmoji', () => {
    expect(phoneDisplay('51987654321')).toBe('+51 987 654 321');
    expect(hasEmoji('Hola 👋')).toBe(true);
    expect(hasEmoji('Hola, ¿qué tal? • ok')).toBe(false);
  });
  it('phoneDisplay deja tal cual lo que no es un número validado', () => {
    expect(phoneDisplay('abc')).toBe('abc');
    expect(phoneDisplay('5190000')).toBe('5190000');
  });
  it('hasEmoji detecta también banderas, tonos de piel, teclas y cualquier carácter fuera del plano básico', () => {
    for (const s of ['Perú 🇵🇪', 'ok \u{1F3FB}', 'paso 1️⃣', '𝐇𝐨𝐥𝐚']) expect(hasEmoji(s), s).toBe(true);
    for (const s of ['Precio: S/ 2,800 → 1,000 W', 'Señor, ¿qué tal? ¡Gracias!', 'Modelo: ___ .\nProblema: ___']) expect(hasEmoji(s), s).toBe(false);
  });
  it('contactChanges sin cambios → []', () => {
    expect(contactChanges(ok(), ok())).toEqual([]);
  });
});
