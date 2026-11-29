import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { applyTexts, parseTexts, textsChanges, textsErrors, textsFromForm, textsOf, textsToForm, TEXT_LIMITS } from '../../src/domain/textsEdit';
import type { Product } from '../../src/domain/types';
import { makeProduct, premiumVariant, variant } from './fixtures';

const real = (): Product[] =>
  readdirSync('src/content/products').map((f) => JSON.parse(readFileSync(`src/content/products/${f}`, 'utf8')) as Product);
const names = (p: Product) => Object.fromEntries(p.variants.map((v) => [v.id, v.name]));

describe('textsEdit (ADR-040)', () => {
  it('abrir y guardar sin tocar nada devuelve exactamente cada moto real', () => {
    for (const p of real()) expect(applyTexts(p, textsFromForm(textsToForm(p))), p.slug).toEqual(p);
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
      'Tecnología 1, título: es obligatorio',
      `Título para Google: máximo ${TEXT_LIMITS.seoTitle} caracteres`,
    ]);
    expect(textsErrors(textsOf(p), names(p))).toEqual([]);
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
