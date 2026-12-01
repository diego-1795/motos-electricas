import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { site } from '../../src/config/site';
import {
  MAX_MESSAGE,
  NUMBER_MISMATCH,
  PREVIEW_MODEL,
  SOCIAL_NETWORKS,
  applySettingsPatch,
  contactChanges,
  contactFieldErrors,
  contactFormPatch,
  fillModel,
  messageLength,
  messagePreview,
  hasEmoji,
  parseContactSettings,
  phoneDisplay,
  socialLinks,
  type ContactSettings,
} from '../../src/domain/contactSettings';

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
  it('redes: rechaza dominios parecidos, otros esquemas, credenciales, puerto, IDN y "https:" sin barras', () => {
    const bad = [
      'https://eviltiktok.com/@raiden',
      'https://tiktok.com.evil.com/@raiden',
      'javascript:alert(1)',
      'JavaScript://www.tiktok.com/%0Aalert(1)',
      'https://user:pass@www.tiktok.com/@raiden',
      'https://user@www.tiktok.com/@raiden',
      'https://www.tiktok.com:8443/@raiden',
      'https://www.tiktök.com/@raiden',
      'https:tiktok.com/@raiden',
      'https:/www.tiktok.com/@raiden',
      'https:\\\\www.tiktok.com/@raiden',
      '//www.tiktok.com/@raiden',
      'www.tiktok.com/@raiden',
    ];
    for (const url of bad) expect(errorsOf({ ...ok(), social: { ...ok().social, tiktok: url } }), url).toEqual(['TikTok: pon el enlace completo del perfil (https://www.tiktok.com/…)']);
  });
  it('redes: guarda el enlace normalizado; los perfiles reales no cambian', () => {
    const real = { tiktok: 'https://www.tiktok.com/@raiden.peru', instagram: 'https://www.instagram.com/raiden.peru/', facebook: 'https://www.facebook.com/RaidenPeruOficial/', youtube: '' };
    const r = parseContactSettings({ ...ok(), social: real });
    expect(r.ok && r.value.social).toEqual(real);
    const n = parseContactSettings({ ...ok(), social: { ...real, tiktok: ' HTTPS://WWW.TikTok.com:443/@raiden.peru ', youtube: 'https://youtube.com' } });
    expect(n.ok && n.value.social).toEqual({ ...real, tiktok: 'https://www.tiktok.com/@raiden.peru', youtube: 'https://youtube.com/' });
  });
  it('redes: rechaza invisibles de dirección, tipos raros y redes desconocidas', () => {
    expect(errorsOf({ ...ok(), social: { ...ok().social, tiktok: 'https://www.tiktok.com/@ra\u202Eiden' } })).toHaveLength(1);
    expect(errorsOf({ ...ok(), social: { ...ok().social, tiktok: 3 } })).toHaveLength(1);
    expect(errorsOf({ ...ok(), social: { ...ok().social, tiktok: null } })).toHaveLength(1);
    expect(errorsOf({ ...ok(), social: { ...ok().social, x: '' } })).toEqual(['red desconocida: x']);
  });
  it('número: 51 + celular de 9 cifras que empieza por 9', () => {
    for (const n of ['51800000000', '5190000000', '+51900000000', '34900000000', ' 51900000000', 51900000000]) expect(errorsOf({ ...ok(), whatsappNumber: n }), String(n)).toHaveLength(1);
  });
  it('mensajes: obligatorios, máximo 500, sin emojis y {modelo} una vez en la consulta', () => {
    const m = ok().messages;
    expect(errorsOf({ ...ok(), messages: { ...m, general: '  ' } })).toEqual(['Asesoría general: es obligatorio']);
    expect(errorsOf({ ...ok(), messages: { ...m, support: 'x'.repeat(501) } })).toEqual(['Soporte técnico: máximo 500 caracteres']);
    expect(errorsOf({ ...ok(), messages: { ...m, support: 'x'.repeat(500) } })).toEqual([]);
    expect(errorsOf({ ...ok(), messages: { ...m, general: 'Hola 👋' } })).toEqual(['Asesoría general: quita «👋» porque algunos clientes no lo verían bien']);
    expect(errorsOf({ ...ok(), messages: { ...m, inquiry: 'Hola' } })).toEqual(['Consulta de un modelo: tiene que llevar {modelo} una vez']);
    expect(errorsOf({ ...ok(), messages: { ...m, inquiry: '{modelo} y {modelo}' } })).toHaveLength(1);
  });
  // ☀ y no ★: ★ (U+2605) cuenta como pictográfico en el ICU de Node 24 pero no en el de Node 22 (CI); ☀ en los dos
  it('emojis: el error nombra los caracteres que fallan (también ®, ™ o ©), sin repetir y enteros', () => {
    const m = ok().messages;
    // ADR-043: "lo" con un carácter, "los" con varios; sin "WhatsApp Web" ni «�»
    const tail = ' porque algunos clientes no los verían bien';
    expect(errorsOf({ ...ok(), messages: { ...m, general: 'Hola, somos RAIDEN®' } })).toEqual(['Asesoría general: quita «®» porque algunos clientes no lo verían bien']);
    expect(errorsOf({ ...ok(), messages: { ...m, general: 'RAIDEN™ © 2026 ® ™' } })).toEqual([`Asesoría general: quita «™», «©» y «®»${tail}`]);
    expect(errorsOf({ ...ok(), messages: { ...m, support: 'Perú \u{1F1F5}\u{1F1EA} 👋\u{1F3FB}' } })).toEqual([`Soporte técnico: quita «\u{1F1F5}\u{1F1EA}» y «👋\u{1F3FB}»${tail}`]);
    expect(errorsOf({ ...ok(), messages: { ...m, general: 'a☀ b♥ c© d® e™ f👋 g🔋' } })).toEqual([`Asesoría general: quita «☀», «♥», «©», «®» y «™»${tail}`]);
  });
  it('{modelo}: la consulta exige la forma exacta, que es la que sustituye el builder', () => {
    const m = ok().messages;
    for (const v of ['Hola, me interesa el {Modelo}', 'Hola, me interesa el { modelo }', 'Hola {modelo} y {MODELO}']) {
      expect(errorsOf({ ...ok(), messages: { ...m, inquiry: v } }), v).toEqual(['Consulta de un modelo: tiene que llevar {modelo} una vez']);
    }
  });
  it('{modelo} solo vale en la consulta (en los demás llegaría tal cual al cliente), con cualquier forma', () => {
    const m = ok().messages;
    for (const v of ['Hola, me interesa el {modelo}', 'Hola {Modelo}', 'Hola { modelo }', 'Hola {\tMODELO }']) {
      expect(errorsOf({ ...ok(), messages: { ...m, general: v } }), v).toEqual(['Asesoría general: {modelo} solo se rellena en «Consulta de un modelo»; quítalo de aquí']);
    }
  });
  it('mensajes: admiten saltos de línea y tabulador; normaliza CRLF y recorta', () => {
    const m = ok().messages;
    const r = parseContactSettings({ ...ok(), messages: { ...m, support: '  Hola,\r\nModelo:\t___\n\nProblema: ___  ' } });
    expect(r.ok && r.value.messages.support).toBe('Hola,\nModelo:\t___\n\nProblema: ___');
  });
  it('mensajes: rechaza caracteres de control e invisibles de dirección', () => {
    const m = ok().messages;
    for (const bad of ['Hola\u0000', 'Hola\u0007', 'Hola\u000B', 'Hola\u007F', 'Hola \u202Eabc', 'Hola \u2066abc']) {
      expect(errorsOf({ ...ok(), messages: { ...m, general: bad } }), JSON.stringify(bad)).toEqual(['Asesoría general: tiene caracteres no permitidos']);
    }
  });
  it('mensajes y redes: rechaza invisibles de ancho cero y el guion blando', () => {
    const m = ok().messages;
    for (const bad of ['Ho\u200Bla', 'Ho\u200Cla', 'Ho\u200Dla', 'Ho\u200Ela', 'Ho\u200Fla', 'Ho\u2060la', 'Ho\uFEFFla', 'Ho\u00ADla']) {
      expect(errorsOf({ ...ok(), messages: { ...m, general: bad } }), JSON.stringify(bad)).toEqual(['Asesoría general: tiene caracteres no permitidos']);
    }
    expect(errorsOf({ ...ok(), social: { ...ok().social, tiktok: 'https://www.tiktok.com/@rai\u200Bden' } })).toHaveLength(1);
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
    for (const s of ['Perú 🇵🇪', 'ok \u{1F3FB}', 'paso 1\uFE0F\u20E3', '𝐇𝐨𝐥𝐚']) expect(hasEmoji(s), s).toBe(true);
    for (const s of ['Precio: S/ 2,800 → 1,000 W', 'Señor, ¿qué tal? ¡Gracias!', 'Modelo: ___ .\nProblema: ___']) expect(hasEmoji(s), s).toBe(false);
  });
  it('contactChanges sin cambios → []', () => {
    expect(contactChanges(ok(), ok())).toEqual([]);
  });
});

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
});

describe('socialLinks (pie y /contacto)', () => {
  const all = { tiktok: 'https://www.tiktok.com/@t', instagram: 'https://www.instagram.com/i/', facebook: 'https://www.facebook.com/f/', youtube: 'https://www.youtube.com/@y' };
  it('una red rellenada se pinta y una vacía no', () => {
    const links = socialLinks({ ...all, youtube: '', facebook: '' });
    expect(links.map((l) => l.network)).toEqual(['instagram', 'tiktok']);
    expect(socialLinks(all).find((l) => l.network === 'youtube')).toEqual({ network: 'youtube', label: 'YouTube', url: all.youtube });
    expect(socialLinks({ tiktok: '', instagram: '', facebook: '', youtube: '' })).toEqual([]);
  });
  it('mantiene el orden de siempre (Instagram, Facebook, TikTok) con YouTube al final y cubre todas las redes', () => {
    expect(socialLinks(all).map((l) => l.label)).toEqual(['Instagram', 'Facebook', 'TikTok', 'YouTube']);
    expect(socialLinks(all).map((l) => l.network).sort()).toEqual([...SOCIAL_NETWORKS].sort());
  });
});

describe('formulario de la pestaña Redes y WhatsApp', () => {
  it('fillModel rellena {modelo} con "Nombre (Versión)" o solo el nombre, como la ficha', () => {
    expect(fillModel('Me interesa {modelo}.', 'Titan Rhino', 'Estándar')).toBe('Me interesa Titan Rhino (Estándar).');
    expect(fillModel('Me interesa {modelo}.', 'Titan Rhino')).toBe('Me interesa Titan Rhino.');
    // Un "$" en el nombre no es un patrón de reemplazo
    expect(fillModel('Me interesa {modelo}.', 'Modelo $&')).toBe('Me interesa Modelo $&.');
  });
  it('messagePreview: el texto tal como llega (sin espacios en los extremos) y la consulta con el modelo de ejemplo', () => {
    expect(messagePreview('general', '  Hola,\r\nquiero asesoría.  ')).toBe('Hola,\nquiero asesoría.');
    expect(messagePreview('inquiry', 'Me interesa {modelo}.')).toBe(`Me interesa ${PREVIEW_MODEL.name} (${PREVIEW_MODEL.variant}).`);
    expect(messagePreview('support', 'Modelo: {modelo}')).toBe('Modelo: {modelo}');
  });
  it('messageLength cuenta como el máximo: sin espacios en los extremos y CRLF como un salto', () => {
    expect(messageLength('  ab\r\ncd  ')).toBe(5);
    expect(messageLength('x'.repeat(MAX_MESSAGE))).toBe(MAX_MESSAGE);
  });

  const form = (f: (s: ContactSettings) => void = () => {}) => {
    const s = ok();
    f(s);
    return s;
  };

  it('sin cambios (o solo espacios alrededor) → patch vacío', () => {
    expect(contactFormPatch(ok(), ok(), '', 'editor')).toEqual({ ok: true, patch: {} });
    const r = contactFormPatch(ok(), form((s) => (s.messages.support = `  ${s.messages.support}\n`)), '', 'admin');
    expect(r).toEqual({ ok: true, patch: {} });
  });
  it('envía solo lo que cambia, ya normalizado', () => {
    const r = contactFormPatch(
      ok(),
      form((s) => {
        s.social.tiktok = ' https://WWW.TIKTOK.COM/@raiden.oficial ';
        s.messages.orderGreeting = 'Hola, quiero hacer este pedido: ';
      }),
      '',
      'editor',
    );
    expect(r).toEqual({ ok: true, patch: { social: { tiktok: 'https://www.tiktok.com/@raiden.oficial' }, messages: { orderGreeting: 'Hola, quiero hacer este pedido:' } } });
  });
  it('vaciar una red es un cambio', () => {
    expect(contactFormPatch(ok(), form((s) => (s.social.facebook = '')), '', 'editor')).toEqual({ ok: true, patch: { social: { facebook: '' } } });
  });
  it('el editor nunca envía el número, aunque el formulario traiga otro', () => {
    const r = contactFormPatch(ok(), form((s) => (s.whatsappNumber = '51911111111')), '51911111111', 'editor');
    expect(r).toEqual({ ok: true, patch: {} });
  });
  it('el admin cambia el número solo si lo repite igual', () => {
    const changed = form((s) => (s.whatsappNumber = '51911111111'));
    const bad = contactFormPatch(ok(), changed, '51911111112', 'admin');
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors).toEqual([NUMBER_MISMATCH]);
      expect(bad.fields).toEqual({ whatsappNumberRepeat: NUMBER_MISMATCH });
    }
    expect(contactFormPatch(ok(), changed, '', 'admin').ok).toBe(false);
    expect(contactFormPatch(ok(), changed, '51911111111', 'admin')).toEqual({ ok: true, patch: { whatsappNumber: '51911111111' } });
    // Sin cambiar el número no hace falta repetirlo
    expect(contactFormPatch(ok(), ok(), '', 'admin')).toEqual({ ok: true, patch: {} });
  });
  it('los errores salen por campo, en llano y sin la etiqueta delante', () => {
    const r = contactFormPatch(
      ok(),
      form((s) => {
        s.social.facebook = 'https://example.com/raiden';
        s.messages.general = 'Hola 👋';
        s.messages.orderGreeting = '';
        s.whatsappNumber = '5191';
      }),
      '5191',
      'admin',
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.fields['social.facebook']).toBe('pon el enlace completo del perfil (https://www.facebook.com/…)');
    expect(r.fields['messages.general']).toBe('quita «👋» porque algunos clientes no lo verían bien');
    // La etiqueta "Pedido: saludo" lleva dos puntos: se corta por la etiqueta, no por el primer ":"
    expect(r.fields['messages.orderGreeting']).toBe('es obligatorio');
    expect(r.fields.whatsappNumber).toMatch(/^51 seguido de un celular de 9 cifras/);
    expect(r.fields.whatsappNumberRepeat).toBeUndefined();
    expect(r.errors).toHaveLength(4);
    expect(r.errors[0]).toMatch(/^Facebook: /);
  });
  it('contactFieldErrors deja fuera de los campos lo que no es de ninguno', () => {
    expect(contactFieldErrors(['campo no permitido: x', 'Instagram: pon el enlace'])).toEqual({ 'social.instagram': 'pon el enlace' });
  });
});
