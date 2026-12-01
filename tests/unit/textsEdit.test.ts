import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { applyTexts, parseTexts, textsChanges, textsErrors, textsFromForm, textsOf, textsToForm, TEXT_LIMITS } from '../../src/domain/textsEdit';
import type { Product } from '../../src/domain/types';
import { makeProduct, premiumVariant, variant } from './fixtures';

const real = (): Product[] =>
  readdirSync('src/content/products').map((f) => JSON.parse(readFileSync(`src/content/products/${f}`, 'utf8')) as Product);
const names = (p: Product) => Object.fromEntries(p.variants.map((v) => [v.id, v.name]));

describe('textsEdit (ADR-040)', () => {
  it('abrir y guardar sin tocar nada devuelve exactamente cada moto real (mismo JSON, mismo orden de claves)', () => {
    for (const p of real()) {
      const out = applyTexts(p, textsFromForm(textsToForm(p)));
      expect(JSON.stringify(out), p.slug).toBe(JSON.stringify(p));
      expect(textsChanges(p, out), p.slug).toEqual([]);
    }
  });

  it('ninguna moto real supera los límites: el editor puede guardarlas todas', () => {
    for (const p of real()) expect(textsErrors(textsOf(p), names(p)), p.slug).toEqual([]);
  });

  it('applyTexts limpia espacios, quita destacados vacíos y borra seo si queda vacío', () => {
    const p = makeProduct({ seo: { title: 'T', description: 'D' }, variants: [variant(), premiumVariant()] });
    const t = textsOf(p);
    const out = applyTexts(p, {
      ...t,
      subtitle: '  Bicimoto   urbana ',
      highlights: ['Uno', '  ', 'Dos'],
      variantDescriptions: { estandar: '', premium: '600 W' },
      seo: { title: '', description: '' },
    });
    expect(out.subtitle).toBe('Bicimoto urbana');
    expect(out.highlights).toEqual(['Uno', 'Dos']);
    expect(out.variants[0]).not.toHaveProperty('description');
    expect(out.variants[1]!.description).toBe('600 W');
    expect(out).not.toHaveProperty('seo');
  });

  it('textsErrors habla en llano: obligatorios y máximos', () => {
    const p = makeProduct();
    const t = { ...textsOf(p), description: ' ', technology: [{ title: '', text: 'x' }], seo: { title: 'x'.repeat(TEXT_LIMITS.seoTitle + 1), description: '' } };
    expect(textsErrors(t, names(p))).toEqual([
      'Descripción: es obligatorio',
      'Título del bloque 1: es obligatorio',
      `Título para Google: máximo ${TEXT_LIMITS.seoTitle} caracteres`,
    ]);
    expect(textsErrors(textsOf(p), names(p))).toEqual([]);
  });

  it('textsErrors numera bloques y preguntas por su posición en el formulario, aunque haya vacíos antes', () => {
    const p = makeProduct();
    const t = textsOf(p);
    expect(textsErrors({ ...t, technology: [{ title: '', text: ' ' }, { title: '', text: 'x' }] }, names(p))).toEqual(['Título del bloque 2: es obligatorio']);
    expect(textsErrors({ ...t, faqs: [{ question: '', answer: '' }, { question: '', answer: '' }, { question: '¿Y?', answer: '' }] }, names(p))).toEqual(['Respuesta 3: es obligatorio']);
    expect(textsErrors({ ...t, highlights: ['Uno', '', 'x'.repeat(TEXT_LIMITS.highlight + 1)] }, names(p))).toEqual([
      `Puntos destacados, línea 3: máximo ${TEXT_LIMITS.highlight} caracteres`,
    ]);
  });

  it('parseTexts rechaza formas incorrectas y versiones desconocidas', () => {
    const p = makeProduct();
    expect(parseTexts('x', ['estandar'])).toEqual({ ok: false, errors: ['texts debe ser un objeto'] });
    const bad = { ...textsOf(p), highlights: 'no', variantDescriptions: { otra: 'x' }, extra: 1 };
    const r = parseTexts(bad, ['estandar']);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual(['campo no permitido en texts: extra', 'variante desconocida: otra', 'texts.highlights debe ser una lista de textos']);
    expect(parseTexts(textsOf(p), ['estandar'])).toEqual({ ok: true, value: textsOf(p) });
  });

  it('parseTexts descarta las claves de más dentro de tecnología, preguntas y SEO', () => {
    const p = makeProduct({ technology: [{ title: 'Motor', text: 'x' }] });
    const raw = { ...textsOf(p), technology: [{ title: 'Motor', text: 'x', evil: 1 }], seo: { title: 'T', description: '', robots: 'noindex' } };
    const r = parseTexts(raw, ['estandar']);
    expect(r.ok && r.value.technology).toEqual([{ title: 'Motor', text: 'x' }]);
    expect(r.ok && r.value.seo).toEqual({ title: 'T', description: '' });
    expect(parseTexts({ ...textsOf(p), faqs: [{ question: '¿?' }] }, ['estandar']).ok).toBe(false);
  });

  it('los límites se miden con el texto ya limpio y cuentan los topes de cantidad', () => {
    const p = makeProduct();
    const t = textsOf(p);
    expect(textsErrors({ ...t, subtitle: `a${' '.repeat(100)}b` }, names(p))).toEqual([]);
    expect(textsErrors({ ...t, highlights: Array.from({ length: 9 }, (_, i) => `D${i}`) }, names(p))).toEqual(['Puntos destacados: máximo 8']);
    expect(textsErrors({ ...t, faqs: [{ question: '¿Pregunta?', answer: ' ' }] }, names(p))).toEqual(['Respuesta 1: es obligatorio']);
    expect(applyTexts(p, { ...t, description: 'Línea 1\r\nLínea 2' }).description).toBe('Línea 1\nLínea 2');
  });

  it('rechaza caracteres de control e invisibles de dirección', () => {
    const p = makeProduct();
    expect(textsErrors({ ...textsOf(p), subtitle: 'Bici\u0000', claim: 'Hola\u202E' }, names(p))).toEqual(['Subtítulo: tiene caracteres no permitidos', 'Eslogan: tiene caracteres no permitidos']);
    expect(textsErrors({ ...textsOf(p), description: 'Línea\tcon tabulador\ny salto' }, names(p))).toEqual([]);
  });

  it('rechaza invisibles de ancho cero y el guion blando', () => {
    const p = makeProduct();
    for (const bad of ['Bi\u200Bci', 'Bi\u200Dci', 'Bi\u200Eci', 'Bi\u2060ci', 'Bi\uFEFFci', 'Bi\u00ADci']) {
      // En la descripción (varias líneas) llegan intactos; en los campos de una línea el FEFF ya se colapsa como espacio
      expect(textsErrors({ ...textsOf(p), description: bad }, names(p)), JSON.stringify(bad)).toEqual(['Descripción: tiene caracteres no permitidos']);
    }
  });

  it('textsChanges nombra lo que cambia para el commit', () => {
    const p = makeProduct({ variants: [variant()] });
    const after = applyTexts(p, { ...textsOf(p), description: 'Nueva', highlights: ['A'], seo: { title: 'T', description: '' }, variantDescriptions: { estandar: '400 W' } });
    expect(textsChanges(p, after)).toEqual(['descripción', 'descripción de Estándar', 'destacados', 'SEO']);
    expect(textsChanges(p, p)).toEqual([]);
  });

  it('el formulario lleva los destacados como líneas', () => {
    const p = makeProduct({ highlights: ['A', 'B'] });
    expect(textsToForm(p).highlights).toBe('A\nB');
    expect(textsFromForm({ ...textsToForm(p), highlights: 'A\n\n C ' }).highlights).toEqual(['A', '', ' C ']);
  });
});
