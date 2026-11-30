// tests/unit/textAlign.test.ts
import { describe, it, expect } from 'vitest';
import {
  applyMentions,
  applyValueChanges,
  diffParts,
  docOf,
  findMentions,
  overrideFeatures,
  priceReview,
  productWithPrices,
  productWithSpecs,
  reviewedPriceBody,
  reviewedSpecsBody,
  specsReviewDoc,
  valueChanges,
  type SpecsBody,
} from '../../src/domain/textAlign';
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

describe('valueChanges por versión (revisión)', () => {
  it('si todas las versiones sobrescriben la potencia, cambiar la de la ficha no propone nada', () => {
    const p = makeProduct({ variants: [variant({ specsOverride: { powerW: 600 } }), premiumVariant({ specsOverride: { powerW: 800 } })] });
    expect(valueChanges(p, productWithSpecs(p, { ...p.specs, powerW: 400 }, {}))).toEqual([]);
  });

  it('ficha 350 → 450 con Estándar sobrescrita a 400: propone "400 W", que es lo que se ve', () => {
    const p = makeProduct({ variants: [variant(), premiumVariant()] });
    const c = valueChanges(p, productWithSpecs(p, { ...p.specs, powerW: 450 }, { estandar: { powerW: 400 } }));
    expect(c.map((x) => x.label)).toEqual(['Potencia: 350 W → 400 W']);
    expect(applyValueChanges('Motor de 350 W', c)).toBe('Motor de 400 W');
  });

  it('ambiguo (Estándar 350 → 400 y Premium 350 → 500): no propone nada', () => {
    const p = makeProduct({ variants: [variant(), premiumVariant({ specsOverride: undefined })] });
    const c = valueChanges(p, productWithSpecs(p, p.specs, { estandar: { powerW: 400 }, premium: { powerW: 500 } }));
    expect(c).toEqual([]);
    expect(applyValueChanges('Motor de 350 W', c)).toBe('Motor de 350 W');
  });
});

describe('características propias de cada versión', () => {
  it('Premium con features propias: 500 → 600 W detecta y aplica su frase', () => {
    const premium = premiumVariant({ specsOverride: { powerW: 500, features: ['Motor sin escobillas con potencia de 500 W'] } });
    const p = makeProduct({ variants: [variant(), premium] });
    const doc = docOf(p);
    expect(doc.variantFeatures).toEqual({ premium: ['Motor sin escobillas con potencia de 500 W'] });
    const after = productWithSpecs(p, p.specs, { premium: { ...premium.specsOverride!, powerW: 600 } });
    const m = findMentions(doc, valueChanges(p, after), names(p));
    const vf = m.find((x) => x.id === 'variantFeatures.premium.0');
    expect(vf).toEqual({ id: 'variantFeatures.premium.0', label: 'Característica 1 de Premium', before: 'Motor sin escobillas con potencia de 500 W', after: 'Motor sin escobillas con potencia de 600 W' });
    const out = applyMentions(doc, m, new Set(['variantFeatures.premium.0']));
    expect(out.variantFeatures.premium).toEqual(['Motor sin escobillas con potencia de 600 W']);
    expect(doc.variantFeatures.premium).toEqual(['Motor sin escobillas con potencia de 500 W']); // no muta
  });

  it('docOf acepta las características de cada versión como tercer parámetro', () => {
    const p = makeProduct();
    expect(docOf(p).variantFeatures).toEqual({});
    expect(docOf(p, ['a'], { estandar: ['b'] })).toMatchObject({ features: ['a'], variantFeatures: { estandar: ['b'] } });
  });
});

describe('más formas de escribir los valores', () => {
  it('autonomía: "entre X y Y km", "X a Y km" y guion largo', () => {
    const p = makeProduct();
    const c = valueChanges(p, productWithSpecs(p, { ...p.specs, rangeKm: 40, rangeMinKm: 35 }, {}));
    expect(applyValueChanges('entre 30 y 35 km; de 30 a 35 km; 30–35 km', c)).toBe('entre 35 y 40 km; de 35 a 40 km; 35-40 km');
  });

  it('carga: "6-8h" sin espacio, y horas iguales como "8 horas" / "8 h"', () => {
    const p = makeProduct();
    const s = p.specs;
    const c = valueChanges(p, productWithSpecs(p, { ...s, battery: { ...s.battery, chargeHours: [5, 7] } }, {}));
    expect(applyValueChanges('carga en 6-8h', c)).toBe('carga en 5-7h');
    const q = makeProduct({ specs: baseSpecs({ battery: { ...s.battery, chargeHours: [8, 8] } }) });
    const c2 = valueChanges(q, productWithSpecs(q, { ...q.specs, battery: { ...q.specs.battery, chargeHours: [6, 6] } }, {}));
    expect(c2.map((x) => x.label)).toEqual(['Carga: 8 h → 6 h']);
    expect(applyValueChanges('8 horas, 8 h u 8h', c2)).toBe('6 horas, 6 h u 6h');
  });

  it('batería: voltaje y Ah sueltos cuando cambian; el par completo sigue ganando', () => {
    const p = makeProduct();
    const s = p.specs;
    const onlyV = valueChanges(p, productWithSpecs(p, { ...s, battery: { ...s.battery, voltage: 60 } }, {}));
    expect(applyValueChanges('batería de 48V, de 48 V y 48V 12Ah', onlyV)).toBe('batería de 60V, de 60 V y 60V 12Ah');
    expect(applyValueChanges('12Ah', onlyV)).toBe('12Ah');
    const onlyAh = valueChanges(p, productWithSpecs(p, { ...s, battery: { ...s.battery, capacityAh: 20 } }, {}));
    expect(applyValueChanges('12Ah, 12 Ah y 48V', onlyAh)).toBe('20Ah, 20 Ah y 48V');
    const both = valueChanges(p, productWithSpecs(p, { ...s, battery: { ...s.battery, voltage: 60, capacityAh: 20 } }, {}));
    expect(applyValueChanges('48 V 12 Ah', both)).toBe('60 V 20 Ah');
  });

  it('precio con céntimos: "S/ 2,799.50" pasa al precio nuevo', () => {
    const p = makeProduct({ variants: [variant({ price: pen(279950) })] });
    const after = { ...p, variants: p.variants.map((v) => ({ ...v, price: pen(280000) })) };
    const c = valueChanges(p, after);
    expect(c.map((x) => x.label)).toEqual(['Precio Estándar: S/ 2,799.50 → S/ 2,800']);
    expect(applyValueChanges('Desde S/ 2,799.50 o S/2,799.50', c)).toBe('Desde S/ 2,800 o S/2,800');
  });

  it('kWh con coma decimal mantiene la coma', () => {
    const p = makeProduct({ specs: baseSpecs({ battery: { ...baseSpecs().battery, capacityKwh: 1.2 } }) });
    const c = valueChanges(p, productWithSpecs(p, { ...p.specs, battery: { ...p.specs.battery, capacityKwh: 1.44 } }, {}));
    expect(applyValueChanges('1,2 kWh o 1.2 kWh', c)).toBe('1,44 kWh o 1.44 kWh');
  });

  it('velocidad: "25 km/h" cambia y "25 km" no', () => {
    const p = makeProduct();
    const c = valueChanges(p, productWithSpecs(p, { ...p.specs, topSpeedKmh: 30 }, {}));
    expect(applyValueChanges('25 km/h, 25km/h y 25 km', c)).toBe('30 km/h, 30km/h y 25 km');
  });
});

describe('applyMentions en todas las ramas', () => {
  it('subtítulo, descripción corta, tecnología, preguntas y SEO', () => {
    const p = makeProduct({
      subtitle: 'Bicimoto de 350 W',
      technology: [{ title: 'Motor 350 W', text: 'Brushless de 350 W.' }],
      faqs: [{ question: '¿Tiene 350 W?', answer: 'Sí, 350 W.' }],
      seo: { title: 'Bicimoto 350 W', description: 'Motor de 350 W.' },
    });
    const after = productWithSpecs(p, { ...p.specs, powerW: 500 }, {});
    const doc = docOf(p);
    const m = findMentions(doc, valueChanges(p, after), names(p));
    const ids = ['subtitle', 'variantDescriptions.estandar', 'technology.0.title', 'technology.0.text', 'faqs.0.question', 'faqs.0.answer', 'seo.title', 'seo.description'];
    expect(m.map((x) => x.id)).toEqual(ids);
    const out = applyMentions(doc, m, new Set(ids));
    expect(out.texts.subtitle).toBe('Bicimoto de 500 W');
    expect(out.texts.variantDescriptions.estandar).toBe('500 W · 48V 12Ah');
    expect(out.texts.technology[0]).toEqual({ title: 'Motor 500 W', text: 'Brushless de 500 W.' });
    expect(out.texts.faqs[0]).toEqual({ question: '¿Tiene 500 W?', answer: 'Sí, 500 W.' });
    expect(out.texts.seo).toEqual({ title: 'Bicimoto 500 W', description: 'Motor de 500 W.' });
  });
});

describe('diffParts (más casos)', () => {
  it('número que crece', () => {
    expect(diffParts('Motor de 800 W', 'Motor de 1800 W')).toEqual({ prefix: 'Motor de ', removed: '800', added: '1800', suffix: ' W' });
  });
  it('cambio al principio', () => {
    expect(diffParts('800 W de potencia', '1,000 W de potencia')).toEqual({ prefix: '', removed: '800', added: '1,000', suffix: ' W de potencia' });
  });
  it('cambio al final', () => {
    expect(diffParts('Potencia de 800', 'Potencia de 900')).toEqual({ prefix: 'Potencia de ', removed: '800', added: '900', suffix: '' });
  });
  it('textos idénticos', () => {
    expect(diffParts('igual', 'igual')).toEqual({ prefix: 'igual', removed: '', added: '', suffix: '' });
  });
  it('no corta un par surrogate (mismo alto, distinto bajo)', () => {
    expect(diffParts('Moto 🛵 ya', 'Moto 🛴 ya')).toEqual({ prefix: 'Moto ', removed: '🛵', added: '🛴', suffix: ' ya' });
  });
  it('no corta un par surrogate (distinto alto, mismo bajo)', () => {
    expect(diffParts('a \u{1F6F5} b', 'a \u{1F2F5} b')).toEqual({ prefix: 'a ', removed: '\u{1F6F5}', added: '\u{1F2F5}', suffix: ' b' });
  });
});

describe('valores que otra versión mantiene', () => {
  it('Estándar se queda en 350 W y Premium 350 → 500: no propone nada para "350 W"', () => {
    const p = makeProduct({ variants: [variant(), premiumVariant({ specsOverride: undefined })] });
    const c = valueChanges(p, productWithSpecs(p, p.specs, { premium: { powerW: 500 } }));
    expect(c).toEqual([]);
    expect(applyValueChanges('Motor de 350 W', c)).toBe('Motor de 350 W');
  });

  it('dos versiones a S/ 1,200 y solo cambia una: no propone nada para "S/ 1,200"', () => {
    const p = makeProduct({ variants: [variant(), premiumVariant({ price: pen(120000) })] });
    const after = { ...p, variants: p.variants.map((v) => (v.id === 'premium' ? { ...v, price: pen(130000) } : v)) };
    const c = valueChanges(p, after);
    expect(c).toEqual([]);
    expect(applyValueChanges('Desde S/ 1,200', c)).toBe('Desde S/ 1,200');
  });
});

describe('"Revisa los textos" al guardar especificaciones', () => {
  it('overrideFeatures: solo las versiones cuyo override nuevo trae features (null o sin features no cuentan)', () => {
    expect(overrideFeatures({ estandar: null, premium: { powerW: 500, features: ['Motor de 500 W'] }, plus: { powerW: 600 } })).toEqual({ premium: ['Motor de 500 W'] });
    expect(overrideFeatures({})).toEqual({});
  });

  it('specsReviewDoc usa las características que se van a enviar, no las de la ficha antigua', () => {
    const p = makeProduct({ variants: [variant(), premiumVariant({ specsOverride: { powerW: 500, features: ['Antigua de 500 W'] } })] });
    const doc = specsReviewDoc(p, { specs: { ...p.specs, features: ['Nueva'] }, variantSpecs: { estandar: { features: ['Propia de 350 W'] }, premium: null } });
    expect(doc.features).toEqual(['Nueva']);
    expect(doc.variantFeatures).toEqual({ estandar: ['Propia de 350 W'] });
    expect(doc.texts.variantDescriptions).toEqual({ estandar: '350 W · 48V 12Ah', premium: '500 W · 48V 20Ah' });
  });

  const setup = () => {
    const p = makeProduct({ variants: [variant(), premiumVariant()] });
    const body: SpecsBody = {
      specs: { ...p.specs, powerW: 400, features: ['Motor de 350 W', 'Alarma'] },
      variantSpecs: { estandar: { features: ['Freno de 350 W'] }, premium: { ...p.variants[1]!.specsOverride! } },
    };
    const mentions = findMentions(specsReviewDoc(p, body), valueChanges(p, productWithSpecs(p, body.specs, body.variantSpecs)), names(p));
    return { p, body, mentions };
  };

  it('reviewedSpecsBody devuelve las características marcadas a specs y a cada versión que ya las tenía', () => {
    const { p, body, mentions } = setup();
    expect(mentions.map((m) => m.id)).toEqual(['variantDescriptions.estandar', 'features.0', 'variantFeatures.estandar.0']);
    const out = reviewedSpecsBody(p, body, mentions, new Set(mentions.map((m) => m.id)));
    expect(out.specs.features).toEqual(['Motor de 400 W', 'Alarma']);
    expect(out.specs.powerW).toBe(400);
    expect(out.variantSpecs).toEqual({ estandar: { features: ['Freno de 400 W'] }, premium: body.variantSpecs.premium });
    expect(out.texts?.variantDescriptions).toEqual({ estandar: '400 W · 48V 12Ah', premium: '500 W · 48V 20Ah' });
    // No muta el cuerpo original
    expect(body.specs.features).toEqual(['Motor de 350 W', 'Alarma']);
    expect(body.variantSpecs.estandar).toEqual({ features: ['Freno de 350 W'] });
  });

  it('reviewedSpecsBody sin textos marcados (solo características) no envía texts', () => {
    const { p, body, mentions } = setup();
    const out = reviewedSpecsBody(p, body, mentions, new Set(['features.0', 'variantFeatures.estandar.0']));
    expect(Object.keys(out).sort()).toEqual(['specs', 'variantSpecs']);
    expect(out.specs.features).toEqual(['Motor de 400 W', 'Alarma']);
    expect(out.variantSpecs.estandar).toEqual({ features: ['Freno de 400 W'] });
  });

  it('reviewedSpecsBody no añade features a versiones sin override o con override null', () => {
    const p = makeProduct({ variants: [variant(), premiumVariant()] });
    const body: SpecsBody = { specs: { ...p.specs, powerW: 400 }, variantSpecs: { estandar: null, premium: { powerW: 500 } } };
    const mentions = findMentions(specsReviewDoc(p, body), valueChanges(p, productWithSpecs(p, body.specs, body.variantSpecs)), names(p));
    const out = reviewedSpecsBody(p, body, mentions, new Set(mentions.map((m) => m.id)));
    expect(out.variantSpecs).toEqual({ estandar: null, premium: { powerW: 500 } });
    expect(out.texts?.variantDescriptions.estandar).toBe('400 W · 48V 12Ah');
  });
});

describe('Revisa los textos al cambiar un precio en la tabla', () => {
  /** Estándar S/ 1,200 y Premium S/ 1,500; el precio sale en el SEO, en una característica de la ficha y en otra de Premium */
  const priced = (): Product =>
    makeProduct({
      specs: baseSpecs({ features: ['Desde S/ 1,200', 'Alarma'] }),
      variants: [variant(), premiumVariant({ specsOverride: { powerW: 500, rangeKm: 50, rangeMinKm: 40, features: ['Premium por S/1500', 'Frenos de disco'] } })],
      seo: { title: 'Águila | S/ 1,200', description: 'Bicimoto eléctrica.' },
    });

  it('productWithPrices cambia solo el importe de las versiones indicadas y no muta la ficha', () => {
    const p = priced();
    const out = productWithPrices(p, { estandar: 130000 });
    expect(out.variants.map((v) => v.price.amount)).toEqual([130000, 150000]);
    expect(p.variants[0]!.price.amount).toBe(120000);
  });

  it('priceReview: el cambio en llano y las frases que dicen el precio antiguo', () => {
    const r = priceReview(priced(), { prices: { estandar: 130000 } });
    expect(r.changes).toEqual(['Precio Estándar: S/ 1,200 → S/ 1,300']);
    expect(r.mentions.map((m) => m.id)).toEqual(['seo.title', 'features.0']);
    expect(r.mentions[0]!.after).toBe('Águila | S/ 1,300');
  });

  it('priceReview: sin menciones del precio antiguo → nada que revisar', () => {
    const p = makeProduct({ variants: [variant(), premiumVariant()] });
    expect(priceReview(p, { prices: { estandar: 130000 } }).mentions).toEqual([]);
  });

  it('reviewedPriceBody: un texto marcado añade texts; una característica de la ficha, specs con la ficha actual', () => {
    const p = priced();
    const body = { prices: { estandar: 130000 } };
    const { mentions } = priceReview(p, body);
    const out = reviewedPriceBody(p, body, mentions, new Set(mentions.map((m) => m.id)));
    expect(Object.keys(out).sort()).toEqual(['prices', 'specs', 'texts']);
    expect(out.prices).toEqual({ estandar: 130000 });
    expect(out.texts!.seo.title).toBe('Águila | S/ 1,300');
    expect(out.specs).toEqual({ ...p.specs, features: ['Desde S/ 1,300', 'Alarma'] });
    // No muta la ficha ni el cuerpo
    expect(p.specs.features).toEqual(['Desde S/ 1,200', 'Alarma']);
    expect(body).toEqual({ prices: { estandar: 130000 } });
  });

  it('reviewedPriceBody: solo lo marcado; nada marcado → solo el precio', () => {
    const p = priced();
    const body = { prices: { estandar: 130000 } };
    const { mentions } = priceReview(p, body);
    expect(Object.keys(reviewedPriceBody(p, body, mentions, new Set(['seo.title']))).sort()).toEqual(['prices', 'texts']);
    expect(Object.keys(reviewedPriceBody(p, body, mentions, new Set(['features.0']))).sort()).toEqual(['prices', 'specs']);
    expect(reviewedPriceBody(p, body, mentions, new Set())).toEqual(body);
  });

  it('reviewedPriceBody: una característica de una versión viaja en variantSpecs, con el resto de su override y solo esa versión', () => {
    const p = priced();
    const body = { prices: { premium: 160000 } };
    const { mentions } = priceReview(p, body);
    expect(mentions.map((m) => m.id)).toEqual(['variantFeatures.premium.0']);
    const out = reviewedPriceBody(p, body, mentions, new Set(mentions.map((m) => m.id)));
    expect(Object.keys(out).sort()).toEqual(['prices', 'variantSpecs']);
    expect(out.variantSpecs).toEqual({ premium: { powerW: 500, rangeKm: 50, rangeMinKm: 40, features: ['Premium por S/1,600', 'Frenos de disco'] } });
  });
});
