// tests/unit/textAlign.test.ts
import { describe, it, expect } from 'vitest';
import { applyMentions, applyValueChanges, diffParts, docOf, findMentions, productWithSpecs, valueChanges } from '../../src/domain/textAlign';
import { pen } from '../../src/domain/money';
import type { Product } from '../../src/domain/types';
import { baseSpecs, makeProduct, premiumVariant, variant } from './fixtures';

const names = (p: Product) => Object.fromEntries(p.variants.map((v) => [v.id, v.name]));

/** La Titan Rhino tal como estaba antes del cambio de William (2026-11-28), reducida a lo que importa */
const titan = (): Product =>
  makeProduct({
    slug: 'titan-rhino',
    specs: baseSpecs({ powerW: 800, features: ['Motor sin escobillas con potencia de 800 W', 'Potencia pico 8000 W'] }),
    variants: [variant({ description: '800 W · 60V 20Ah', price: pen(270000) })],
    description: 'Trimoto eléctrica de 800 W con hasta 250 kg de carga.',
    highlights: ['Motor de 800 W con modo reversa', 'Hasta 250 kg de carga'],
    technology: [
      { title: 'Motor', text: 'Motor sin escobillas de 800 W con controlador de 12 tubos.' },
      { title: 'Batería', text: 'Pico de 1800 W y 800 Wh de reserva.' },
    ],
    seo: { title: 'Titan Rhino | S/ 2,700', description: 'Trimoto RAIDEN: motor 800 W, hasta 250 kg. S/2700, IGV incluido.' },
  });

describe('valueChanges', () => {
  it('potencia 800 → 1000: "800 W" pasa a "1,000 W" y respeta "800W"', () => {
    const p = titan();
    const c = valueChanges(p, productWithSpecs(p, { ...p.specs, powerW: 1000 }, {}));
    expect(c.map((x) => x.label)).toEqual(['Potencia: 800 W → 1,000 W']);
    expect(applyValueChanges('de 800 W y 800W', c)).toBe('de 1,000 W y 1,000W');
  });

  it('no toca números que solo se parecen: 1800 W, 800 Wh, 8000 W, 1,800 W', () => {
    const p = titan();
    const c = valueChanges(p, productWithSpecs(p, { ...p.specs, powerW: 1000 }, {}));
    for (const s of ['1800 W', '800 Wh', '8000 W', '1,800 W', '2.800 W']) expect(applyValueChanges(s, c)).toBe(s);
  });

  it('precio: "S/ 2,700" y "S/2700" pasan a S/ 2,800', () => {
    const p = titan();
    const after = { ...p, variants: p.variants.map((v) => ({ ...v, price: pen(280000) })) };
    const c = valueChanges(p, after);
    expect(c.map((x) => x.label)).toEqual(['Precio Estándar: S/ 2,700 → S/ 2,800']);
    expect(applyValueChanges('Desde S/ 2,700 o S/2700. No S/ 2,7001', c)).toBe('Desde S/ 2,800 o S/2,800. No S/ 2,7001');
  });

  it('autonomía de un solo valor no confunde "25 km" con "25 km/h"', () => {
    const p = makeProduct({ specs: baseSpecs({ rangeKm: 25, rangeMinKm: 25 }) });
    const c = valueChanges(p, productWithSpecs(p, { ...p.specs, rangeKm: 30, rangeMinKm: 30 }, {}));
    expect(applyValueChanges('25 km de autonomía a 25 km/h', c)).toBe('30 km de autonomía a 25 km/h');
  });

  it('rango, batería, carga y garantía', () => {
    const p = makeProduct();
    const s = p.specs;
    const after = productWithSpecs(p, { ...s, rangeKm: 40, rangeMinKm: 35, battery: { ...s.battery, voltage: 60, capacityAh: 20, chargeHours: [5, 7] }, warrantyMonths: 12 }, {});
    const c = valueChanges(p, after);
    expect(applyValueChanges('30-35 km, 48V 12Ah, carga en 6-8 horas, 6 meses de garantía', c)).toBe('35-40 km, 60V 20Ah, carga en 5-7 horas, 12 meses de garantía');
  });

  it('sustituciones encadenadas en un solo recorrido: 350 → 500 y 500 → 600', () => {
    const p = makeProduct({ variants: [variant(), premiumVariant()] });
    const after = productWithSpecs(p, { ...p.specs, powerW: 500 }, { premium: { ...p.variants[1]!.specsOverride!, powerW: 600 } });
    expect(applyValueChanges('350 W o 500 W', valueChanges(p, after))).toBe('500 W o 600 W');
  });

  it('sin cambios de valor → []', () => {
    const p = titan();
    expect(valueChanges(p, p)).toEqual([]);
  });
});

describe('findMentions y applyMentions', () => {
  it('Titan Rhino 800 → 1,000 W: las 6 frases de la ficha, y ninguna de las que solo se parecen', () => {
    const p = titan();
    const after = productWithSpecs(p, { ...p.specs, powerW: 1000 }, {});
    const m = findMentions(docOf(p, after.specs.features), valueChanges(p, after), names(p));
    expect(m.map((x) => x.id)).toEqual(['description', 'variantDescriptions.estandar', 'highlights.0', 'technology.0.text', 'seo.description', 'features.0']);
    expect(m[0]).toEqual({ id: 'description', label: 'Descripción', before: p.description, after: 'Trimoto eléctrica de 1,000 W con hasta 250 kg de carga.' });
  });

  it('el cambio de precio encuentra el SEO', () => {
    const p = titan();
    const after = { ...p, variants: p.variants.map((v) => ({ ...v, price: pen(280000) })) };
    const m = findMentions(docOf(p), valueChanges(p, after), names(p));
    expect(m.map((x) => [x.id, x.after])).toEqual([
      ['seo.title', 'Titan Rhino | S/ 2,800'],
      ['seo.description', 'Trimoto RAIDEN: motor 800 W, hasta 250 kg. S/2,800, IGV incluido.'],
    ]);
  });

  it('applyMentions aplica solo lo marcado', () => {
    const p = titan();
    const after = productWithSpecs(p, { ...p.specs, powerW: 1000 }, {});
    const doc = docOf(p, after.specs.features);
    const m = findMentions(doc, valueChanges(p, after), names(p));
    const out = applyMentions(doc, m, new Set(['highlights.0', 'features.0']));
    expect(out.texts.highlights[0]).toBe('Motor de 1,000 W con modo reversa');
    expect(out.features[0]).toBe('Motor sin escobillas con potencia de 1,000 W');
    expect(out.texts.description).toBe(p.description);
    expect(doc.texts.highlights[0]).toBe('Motor de 800 W con modo reversa'); // no muta
  });
});

describe('diffParts', () => {
  it('separa lo común de lo que cambia', () => {
    expect(diffParts('Motor de 800 W.', 'Motor de 1,000 W.')).toEqual({ prefix: 'Motor de ', removed: '800', added: '1,000', suffix: ' W.' });
  });
});
