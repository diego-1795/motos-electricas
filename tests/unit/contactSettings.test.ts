import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { site } from '../../src/config/site';
import {
  SOCIAL_NETWORKS,
  applySettingsPatch,
  contactChanges,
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
  it('número: 51 + móvil de 9 cifras que empieza por 9', () => {
    for (const n of ['51800000000', '5190000000', '+51900000000', '34900000000', ' 51900000000', 51900000000]) expect(errorsOf({ ...ok(), whatsappNumber: n }), String(n)).toHaveLength(1);
  });
  it('mensajes: obligatorios, máximo 500, sin emojis y {modelo} una vez en la consulta', () => {
    const m = ok().messages;
    expect(errorsOf({ ...ok(), messages: { ...m, general: '  ' } })).toEqual(['Asesoría general: es obligatorio']);
    expect(errorsOf({ ...ok(), messages: { ...m, support: 'x'.repeat(501) } })).toEqual(['Soporte técnico: máximo 500 caracteres']);
    expect(errorsOf({ ...ok(), messages: { ...m, support: 'x'.repeat(500) } })).toEqual([]);
    expect(errorsOf({ ...ok(), messages: { ...m, general: 'Hola 👋' } })).toEqual(['Asesoría general: quita «👋», en WhatsApp Web los emojis y algunos símbolos se ven como «�»']);
    expect(errorsOf({ ...ok(), messages: { ...m, inquiry: 'Hola' } })).toEqual(['Consulta de un modelo: tiene que llevar {modelo} una vez']);
    expect(errorsOf({ ...ok(), messages: { ...m, inquiry: '{modelo} y {modelo}' } })).toHaveLength(1);
  });
  it('emojis: el error nombra los caracteres que fallan (también ®, ™ o ©), sin repetir y enteros', () => {
    const m = ok().messages;
    const tail = ', en WhatsApp Web los emojis y algunos símbolos se ven como «�»';
    expect(errorsOf({ ...ok(), messages: { ...m, general: 'Hola, somos RAIDEN®' } })).toEqual([`Asesoría general: quita «®»${tail}`]);
    expect(errorsOf({ ...ok(), messages: { ...m, general: 'RAIDEN™ © 2026 ® ™' } })).toEqual([`Asesoría general: quita «™», «©» y «®»${tail}`]);
    expect(errorsOf({ ...ok(), messages: { ...m, support: 'Perú \u{1F1F5}\u{1F1EA} 👋\u{1F3FB}' } })).toEqual([`Soporte técnico: quita «\u{1F1F5}\u{1F1EA}» y «👋\u{1F3FB}»${tail}`]);
    expect(errorsOf({ ...ok(), messages: { ...m, general: 'a★ b♥ c© d® e™ f👋 g🔋' } })).toEqual([`Asesoría general: quita «★», «♥», «©», «®» y «™»${tail}`]);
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
