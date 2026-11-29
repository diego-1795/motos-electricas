# Plan A — Textos de cada moto y aviso "Revisa los textos"

> **Para agentes:** SUB-SKILL OBLIGATORIO: usa superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans para ejecutar este plan tarea a tarea. Los pasos usan casillas (`- [ ]`) para el seguimiento. Antes de repartir, pregunta a Diego cómo quiere el reparto; los subagentes van siempre en Fable.

**Objetivo:** que admin y editor puedan editar los textos de cada moto desde `/admin`, y que, al cambiar un precio o una especificación, el panel proponga actualizar los textos que todavía dicen el valor antiguo, todo en un solo guardado.

**Arquitectura:**
- Dos módulos puros en `src/domain`:
  - `textsEdit.ts`: textos de la ficha ↔ formulario, validación y resumen de cambios.
  - `textAlign.ts`: qué valores cambian, dónde aparecen en los textos y cómo quedan.
- El PATCH de producto acepta `texts`, y el servidor revalida la ficha resultante.
- En el panel:
  - un diálogo nuevo, `TextsDialog`;
  - un paso compartido, `TextReview`, que usan `SpecsDialog` (especificaciones) y `CatalogTable` (precio).

**Tecnologías:** Astro 7 estático, islas de Preact y Pages Functions (`functions/api/admin`). Tests con vitest (`tests/unit`) y Playwright (`tests/e2e`, con la API del panel mockeada).

**Spec:** `docs/26-spec-textos-y-contacto.md`, parte A. **ADR:** 040.

**Verificación (CLAUDE.md):** `npm run check && npm run build && npm test`, más `npx playwright test` al final.

---

## Mapa de ficheros

| Fichero | Qué hace |
|---|---|
| `src/domain/textsEdit.ts` (nuevo) | `ProductTexts`, `textsOf`, `applyTexts`, `parseTexts`, `textsErrors`, `textsChanges`, formulario (`textsToForm` / `textsFromForm`) y límites |
| `src/domain/textAlign.ts` (nuevo) | `valueChanges`, `applyValueChanges`, `docOf`, `findMentions`, `applyMentions`, `productWithSpecs`, `diffParts` |
| `src/domain/admin.ts` | `ProductPatch.texts?: ProductTexts` |
| `src/domain/adminPolicy.ts` | Clave `texts` en el PATCH; `applyProductPatch` la aplica y la describe |
| `functions/api/admin/_lib/handlers.ts` | Revalida la ficha cuando el PATCH lleva `texts` |
| `src/islands/admin/SpecsDialog.tsx` | Exporta `useSave` (con `saving` y mensaje de "sin cambios"); paso "Revisa los textos" al guardar |
| `src/islands/admin/TextsDialog.tsx` (nuevo) | Diálogo "Textos" |
| `src/islands/admin/TextReview.tsx` (nuevo) | Lista de frases con casilla, el antes y el después, y los tres botones |
| `src/islands/admin/CatalogTable.tsx` | Botón **Textos**; el precio pasa por "Revisa los textos" si hace falta |
| `src/islands/admin/AdminApp.tsx` | Diálogo `texts` |
| `src/styles/admin.css` | Estilos de `TextReview` y de las listas del diálogo |
| `tests/unit/textsEdit.test.ts`, `tests/unit/textAlign.test.ts` (nuevos) | Lógica pura |
| `tests/unit/admin-policy.test.ts`, `tests/unit/admin-handlers.test.ts` | PATCH con `texts` |
| `tests/e2e/admin.spec.ts` | Mock con `texts` y tres e2e nuevos |
| `docs/21-decisions.md`, `docs/24-guia-administrador.md` | ADR-040 y guía (también sale en `/admin/ayuda`) |

---

### Tarea 1: `textsEdit.ts`, textos de la ficha y su formulario

**Ficheros:**
- Crear: `src/domain/textsEdit.ts`
- Test: `tests/unit/textsEdit.test.ts`

- [ ] **Paso 1: escribir el test que falla**

```ts
// tests/unit/textsEdit.test.ts
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { applyTexts, parseTexts, textsChanges, textsErrors, textsFromForm, textsOf, textsToForm, TEXT_LIMITS } from '../../src/domain/textsEdit';
import type { Product } from '../../src/domain/types';
import { makeProduct, premiumVariant, variant } from './fixtures';

const real = (): Product[] =>
  readdirSync('src/content/products').map((f) => JSON.parse(readFileSync(`src/content/products/${f}`, 'utf8')) as Product);
const names = (p: Product) => Object.fromEntries(p.variants.map((v) => [v.id, v.name]));

describe('textsEdit', () => {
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
```

- [ ] **Paso 2: ejecutarlo y comprobar que falla**

Ejecuta: `npx vitest run tests/unit/textsEdit.test.ts`
Esperado: FAIL con "Failed to resolve import ../../src/domain/textsEdit".

- [ ] **Paso 3: implementación mínima**

```ts
// src/domain/textsEdit.ts
import type { FAQ, Product } from './types';

/**
 * Textos de una moto editables desde el panel por admin y editor (ADR-040). Las características
 * (`specs.features`) siguen en Especificaciones. Puro: lo usan el panel y el servidor.
 */
export interface ProductTexts {
  subtitle: string;
  claim: string;
  description: string;
  /** variantId → descripción corta ('' = sin descripción) */
  variantDescriptions: Record<string, string>;
  highlights: string[];
  technology: { title: string; text: string }[];
  faqs: FAQ[];
  seo: { title: string; description: string };
}

/** Formulario del diálogo: igual que ProductTexts, pero con los destacados uno por línea */
export type TextsForm = Omit<ProductTexts, 'highlights'> & { highlights: string };

export const TEXT_LIMITS = {
  subtitle: 80,
  claim: 100,
  description: 1000,
  variantDescription: 120,
  highlights: 8,
  highlight: 120,
  technology: 10,
  techTitle: 60,
  techText: 600,
  faqs: 12,
  question: 200,
  answer: 1000,
  seoTitle: 90,
  seoDescription: 300,
} as const;

/** Por encima de esto Google suele cortar el título (aviso, no error) */
export const SEO_TITLE_IDEAL = 60;

const TEXT_KEYS = new Set(['subtitle', 'claim', 'description', 'variantDescriptions', 'highlights', 'technology', 'faqs', 'seo']);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const block = (s: string) => s.replace(/\r\n?/g, '\n').trim();

export function textsOf(p: Product): ProductTexts {
  return {
    subtitle: p.subtitle,
    claim: p.claim,
    description: p.description,
    variantDescriptions: Object.fromEntries(p.variants.map((v) => [v.id, v.description ?? ''])),
    highlights: [...p.highlights],
    technology: p.technology.map((t) => ({ title: t.title, text: t.text })),
    faqs: p.faqs.map((f) => ({ question: f.question, answer: f.answer })),
    seo: { title: p.seo?.title ?? '', description: p.seo?.description ?? '' },
  };
}

/** Devuelve una copia de la ficha con los textos aplicados (limpios). Mantiene el orden de las claves del JSON. */
export function applyTexts(p: Product, t: ProductTexts): Product {
  const out: Product = {
    ...p,
    subtitle: oneLine(t.subtitle),
    claim: oneLine(t.claim),
    description: block(t.description),
    variants: p.variants.map((v) => {
      const d = oneLine(t.variantDescriptions[v.id] ?? v.description ?? '');
      const { description: _old, ...rest } = v;
      return d ? { ...v, description: d } : rest;
    }),
    highlights: t.highlights.map(oneLine).filter(Boolean),
    technology: t.technology.map((x) => ({ title: oneLine(x.title), text: block(x.text) })).filter((x) => x.title || x.text),
    faqs: t.faqs.map((f) => ({ question: oneLine(f.question), answer: block(f.answer) })).filter((f) => f.question || f.answer),
  };
  const title = oneLine(t.seo.title);
  const description = oneLine(t.seo.description);
  if (title || description) out.seo = { ...(title ? { title } : {}), ...(description ? { description } : {}) };
  else delete out.seo;
  return out;
}

/** Forma del `texts` que llega al PATCH; no valida longitudes (eso es textsErrors) */
export function parseTexts(raw: unknown, variantIds: string[]): { ok: true; value: ProductTexts } | { ok: false; errors: string[] } {
  if (!isObj(raw)) return { ok: false, errors: ['texts debe ser un objeto'] };
  const errors = Object.keys(raw).filter((k) => !TEXT_KEYS.has(k)).map((k) => `campo no permitido en texts: ${k}`);
  for (const k of ['subtitle', 'claim', 'description'] as const) if (typeof raw[k] !== 'string') errors.push(`texts.${k} debe ser texto`);
  const vd = raw.variantDescriptions;
  if (!isObj(vd)) errors.push('texts.variantDescriptions debe ser un objeto versión → texto');
  else
    for (const [id, d] of Object.entries(vd)) {
      if (!variantIds.includes(id)) errors.push(`variante desconocida: ${id}`);
      if (typeof d !== 'string') errors.push(`texts.variantDescriptions.${id} debe ser texto`);
    }
  if (!Array.isArray(raw.highlights) || raw.highlights.some((h) => typeof h !== 'string')) errors.push('texts.highlights debe ser una lista de textos');
  const pairs = (v: unknown, a: string, b: string, k: string) => {
    if (!Array.isArray(v) || v.some((x) => !isObj(x) || typeof x[a] !== 'string' || typeof x[b] !== 'string')) errors.push(`texts.${k} debe ser una lista de { ${a}, ${b} }`);
  };
  pairs(raw.technology, 'title', 'text', 'technology');
  pairs(raw.faqs, 'question', 'answer', 'faqs');
  if (!isObj(raw.seo) || typeof raw.seo.title !== 'string' || typeof raw.seo.description !== 'string') errors.push('texts.seo debe ser { title, description }');
  return errors.length ? { ok: false, errors } : { ok: true, value: raw as unknown as ProductTexts };
}

/** Errores en llano (obligatorios y máximos); [] si se puede guardar */
export function textsErrors(t: ProductTexts, variantNames: Record<string, string>): string[] {
  const L = TEXT_LIMITS;
  const e: string[] = [];
  const req = (v: string, label: string, max: number) => {
    if (!v.trim()) e.push(`${label}: es obligatorio`);
    else if (v.trim().length > max) e.push(`${label}: máximo ${max} caracteres`);
  };
  const opt = (v: string, label: string, max: number) => {
    if (v.trim().length > max) e.push(`${label}: máximo ${max} caracteres`);
  };
  req(t.subtitle, 'Subtítulo', L.subtitle);
  req(t.claim, 'Claim', L.claim);
  req(t.description, 'Descripción', L.description);
  for (const [id, d] of Object.entries(t.variantDescriptions)) opt(d, `Descripción corta de ${variantNames[id] ?? id}`, L.variantDescription);
  const highlights = t.highlights.filter((h) => h.trim());
  if (highlights.length > L.highlights) e.push(`Puntos destacados: máximo ${L.highlights}`);
  highlights.forEach((h, i) => opt(h, `Destacado ${i + 1}`, L.highlight));
  const tech = t.technology.filter((x) => x.title.trim() || x.text.trim());
  if (tech.length > L.technology) e.push(`Tecnología: máximo ${L.technology} bloques`);
  tech.forEach((x, i) => {
    req(x.title, `Tecnología ${i + 1}, título`, L.techTitle);
    req(x.text, `Tecnología ${i + 1}, texto`, L.techText);
  });
  const faqs = t.faqs.filter((f) => f.question.trim() || f.answer.trim());
  if (faqs.length > L.faqs) e.push(`Preguntas frecuentes: máximo ${L.faqs}`);
  faqs.forEach((f, i) => {
    req(f.question, `Pregunta ${i + 1}`, L.question);
    req(f.answer, `Respuesta ${i + 1}`, L.answer);
  });
  opt(t.seo.title, 'Título para Google', L.seoTitle);
  opt(t.seo.description, 'Descripción para Google', L.seoDescription);
  return e;
}

/** Qué textos cambian entre dos versiones de la ficha (para el cuerpo del commit) */
export function textsChanges(before: Product, after: Product): string[] {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const out: string[] = [];
  if (before.subtitle !== after.subtitle) out.push('subtítulo');
  if (before.claim !== after.claim) out.push('claim');
  if (before.description !== after.description) out.push('descripción');
  for (const v of after.variants) {
    const b = before.variants.find((x) => x.id === v.id);
    if ((b?.description ?? '') !== (v.description ?? '')) out.push(`descripción de ${v.name}`);
  }
  if (!same(before.highlights, after.highlights)) out.push('destacados');
  if (!same(before.technology, after.technology)) out.push('tecnología');
  if (!same(before.faqs, after.faqs)) out.push('preguntas frecuentes');
  if (!same(before.seo ?? {}, after.seo ?? {})) out.push('SEO');
  return out;
}

export function textsToForm(p: Product): TextsForm {
  const t = textsOf(p);
  return { ...t, highlights: t.highlights.join('\n') };
}

export function textsFromForm(f: TextsForm): ProductTexts {
  return { ...f, highlights: f.highlights.split('\n') };
}
```

- [ ] **Paso 4: ejecutar los tests y comprobar que pasan**

Ejecuta: `npx vitest run tests/unit/textsEdit.test.ts`
Esperado: PASS (6 tests). Si falla el de ida y vuelta por una moto real, mira qué campo difiere: no "arregles" el contenido real sin preguntar a Diego.

- [ ] **Paso 5: commit**

```bash
git add src/domain/textsEdit.ts tests/unit/textsEdit.test.ts
git commit -m "feat(domain): textos de la moto editables (textsEdit, ADR-040)"
```

---

### Tarea 2: `textAlign.ts`, valores que cambian y textos que los mencionan

**Ficheros:**
- Crear: `src/domain/textAlign.ts`
- Test: `tests/unit/textAlign.test.ts`

- [ ] **Paso 1: escribir el test que falla**

```ts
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
```

- [ ] **Paso 2: ejecutarlo y comprobar que falla**

Ejecuta: `npx vitest run tests/unit/textAlign.test.ts`
Esperado: FAIL con "Failed to resolve import ../../src/domain/textAlign".

- [ ] **Paso 3: implementación mínima**

```ts
// src/domain/textAlign.ts
import { formatMoney } from './money';
import { batteryLabel, effectiveSpecs, rangeLabel } from './product';
import type { SpecsOverride } from './specsEdit';
import { textsOf, type ProductTexts } from './textsEdit';
import type { Product, Specs } from './types';

/**
 * Aviso "Revisa los textos" (ADR-040): al cambiar un precio o una especificación desde el panel,
 * qué textos de la moto todavía dicen el valor antiguo y cómo quedarían. Puro.
 */

/** Un valor que cambia; cada par es una forma de escribirlo ("800 W", "800W") y su sustituta */
export interface ValueChange {
  label: string;
  pairs: { from: string; to: string }[];
}

/** Textos de la moto más sus características (que viven en specs) */
export interface TextDoc {
  texts: ProductTexts;
  features: string[];
}

export interface Mention {
  /** Ruta del campo: "description", "highlights.0", "technology.1.text", "seo.title", "features.2"… */
  id: string;
  label: string;
  before: string;
  after: string;
}

const grouped = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
/** Formas de escribir un número: "1,000" y "1000"; "1.2" y "1,2" */
const nums = (n: number) => [...new Set([grouped(n), String(n), String(n).replace('.', ',')])];
const withUnit = (old: number, next: number, unit: string) =>
  nums(old).flatMap((s) => [
    { from: `${s} ${unit}`, to: `${grouped(next)} ${unit}` },
    { from: `${s}${unit}`, to: `${grouped(next)}${unit}` },
  ]);

function numberChange(label: string, before: number | undefined, after: number | undefined, unit: string): ValueChange | null {
  if (before === undefined || after === undefined || before === after) return null;
  return { label: `${label}: ${grouped(before)} ${unit} → ${grouped(after)} ${unit}`, pairs: withUnit(before, after, unit) };
}

function rangeChange(b: Specs, a: Specs): ValueChange | null {
  if (rangeLabel(b) === rangeLabel(a)) return null;
  const to = rangeLabel(a);
  const min = b.rangeMinKm;
  const forms = min && min !== b.rangeKm ? [`${min}-${b.rangeKm} km`, `${min}–${b.rangeKm} km`, `${min} - ${b.rangeKm} km`] : [`${b.rangeKm} km`];
  const pairs = forms.flatMap((from) => [
    { from, to },
    { from: from.replace(' km', 'km'), to: to.replace(' km', 'km') },
  ]);
  return { label: `Autonomía: ${rangeLabel(b)} → ${to}`, pairs };
}

function batteryChange(b: Specs, a: Specs): ValueChange | null {
  const [V, Ah, V2, Ah2] = [b.battery.voltage, b.battery.capacityAh, a.battery.voltage, a.battery.capacityAh];
  if (V === V2 && Ah === Ah2) return null;
  return {
    label: `Batería: ${batteryLabel(b)} → ${batteryLabel(a)}`,
    pairs: [
      { from: `${V}V ${Ah}Ah`, to: `${V2}V ${Ah2}Ah` },
      { from: `${V} V ${Ah} Ah`, to: `${V2} V ${Ah2} Ah` },
    ],
  };
}

function chargeChange(b: Specs, a: Specs): ValueChange | null {
  const [b1, b2] = b.battery.chargeHours;
  const [a1, a2] = a.battery.chargeHours;
  if (b1 === a1 && b2 === a2) return null;
  const pairs = ['horas', 'h'].flatMap((u) => [
    { from: `${b1}-${b2} ${u}`, to: `${a1}-${a2} ${u}` },
    { from: `${b1}–${b2} ${u}`, to: `${a1}-${a2} ${u}` },
  ]);
  return { label: `Carga: ${b1}-${b2} h → ${a1}-${a2} h`, pairs };
}

function specChanges(b: Specs, a: Specs): ValueChange[] {
  return [
    numberChange('Potencia', b.powerW, a.powerW, 'W'),
    numberChange('Velocidad máxima', b.topSpeedKmh, a.topSpeedKmh, 'km/h'),
    rangeChange(b, a),
    batteryChange(b, a),
    numberChange('Capacidad', b.battery.capacityKwh, a.battery.capacityKwh, 'kWh'),
    numberChange('Carga máxima', b.maxLoadKg, a.maxLoadKg, 'kg'),
    chargeChange(b, a),
    numberChange('Garantía', b.warrantyMonths, a.warrantyMonths, 'meses'),
  ].filter((c): c is ValueChange => c !== null);
}

function priceChanges(before: Product, after: Product): ValueChange[] {
  return after.variants.flatMap((v) => {
    const old = before.variants.find((x) => x.id === v.id);
    if (!old || old.price.amount === v.price.amount) return [];
    const to = formatMoney(v.price);
    const pairs = nums(old.price.amount / 100).flatMap((n) => [
      { from: `S/ ${n}`, to },
      { from: `S/${n}`, to: to.replace('S/ ', 'S/') },
    ]);
    return [{ label: `Precio ${v.name}: ${formatMoney(old.price)} → ${to}`, pairs }];
  });
}

/** Valores que cambian entre dos versiones de la ficha: precios, especificaciones de la ficha y de cada versión */
export function valueChanges(before: Product, after: Product): ValueChange[] {
  const all = [...priceChanges(before, after), ...specChanges(before.specs, after.specs)];
  for (const v of after.variants) {
    const old = before.variants.find((x) => x.id === v.id);
    if (old) all.push(...specChanges(effectiveSpecs(before, old), effectiveSpecs(after, v)));
  }
  // La ficha y una versión que no la cambia dan el mismo par: se queda el primero
  const seen = new Set<string>();
  return all
    .map((c) => ({ ...c, pairs: c.pairs.filter((p) => (seen.has(p.from) ? false : (seen.add(p.from), true))) }))
    .filter((c) => c.pairs.length > 0);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/** Solo números completos: ni "1800 W" ni "1,800 W" por "800 W"; ni "800 Wh" ni "25 km/h" por "800 W" / "25 km" */
const bounded = (from: string) => `(?<![\\p{L}\\p{N}]|\\p{N}[.,])${escapeRe(from)}(?![\\p{L}\\p{N}/]|[.,]\\p{N})`;

/** Sustituye todas las formas antiguas en un solo recorrido (lo ya sustituido no se vuelve a tocar) */
export function applyValueChanges(text: string, changes: ValueChange[]): string {
  const pairs = changes.flatMap((c) => c.pairs).sort((a, b) => b.from.length - a.from.length);
  if (!pairs.length || !text) return text;
  const to = new Map(pairs.map((p) => [p.from, p.to]));
  return text.replace(new RegExp(pairs.map((p) => bounded(p.from)).join('|'), 'gu'), (m) => to.get(m) ?? m);
}

export function docOf(p: Product, features: string[] = p.specs.features): TextDoc {
  return { texts: textsOf(p), features: [...features] };
}

function fields(doc: TextDoc, variantNames: Record<string, string>): { id: string; label: string; value: string }[] {
  const t = doc.texts;
  return [
    { id: 'subtitle', label: 'Subtítulo', value: t.subtitle },
    { id: 'claim', label: 'Claim', value: t.claim },
    { id: 'description', label: 'Descripción', value: t.description },
    ...Object.entries(t.variantDescriptions).map(([id, value]) => ({ id: `variantDescriptions.${id}`, label: `Descripción corta de ${variantNames[id] ?? id}`, value })),
    ...t.highlights.map((value, i) => ({ id: `highlights.${i}`, label: `Destacado ${i + 1}`, value })),
    ...t.technology.flatMap((x, i) => [
      { id: `technology.${i}.title`, label: `Tecnología: ${x.title} (título)`, value: x.title },
      { id: `technology.${i}.text`, label: `Tecnología: ${x.title}`, value: x.text },
    ]),
    ...t.faqs.flatMap((f, i) => [
      { id: `faqs.${i}.question`, label: `Pregunta ${i + 1}`, value: f.question },
      { id: `faqs.${i}.answer`, label: `Respuesta ${i + 1}`, value: f.answer },
    ]),
    { id: 'seo.title', label: 'Título para Google', value: t.seo.title },
    { id: 'seo.description', label: 'Descripción para Google', value: t.seo.description },
    ...doc.features.map((value, i) => ({ id: `features.${i}`, label: `Característica ${i + 1}`, value })),
  ];
}

/** Textos que mencionan un valor antiguo, campo a campo, con cómo quedarían */
export function findMentions(doc: TextDoc, changes: ValueChange[], variantNames: Record<string, string>): Mention[] {
  if (!changes.length) return [];
  return fields(doc, variantNames).flatMap((f) => {
    const after = applyValueChanges(f.value, changes);
    return after === f.value ? [] : [{ id: f.id, label: f.label, before: f.value, after }];
  });
}

/** Copia del documento con las menciones marcadas ya sustituidas */
export function applyMentions(doc: TextDoc, mentions: Mention[], selected: ReadonlySet<string>): TextDoc {
  const out = structuredClone(doc);
  for (const m of mentions) {
    if (!selected.has(m.id)) continue;
    const [head, key = '', sub] = m.id.split('.');
    if (head === 'features') out.features[Number(key)] = m.after;
    else if (head === 'highlights') out.texts.highlights[Number(key)] = m.after;
    else if (head === 'technology') out.texts.technology[Number(key)]![sub as 'title' | 'text'] = m.after;
    else if (head === 'faqs') out.texts.faqs[Number(key)]![sub as 'question' | 'answer'] = m.after;
    else if (head === 'variantDescriptions') out.texts.variantDescriptions[key] = m.after;
    else if (head === 'seo') out.texts.seo[key as 'title' | 'description'] = m.after;
    else out.texts[head as 'subtitle' | 'claim' | 'description'] = m.after;
  }
  return out;
}

/** La ficha con unas especificaciones nuevas (lo que guardaría SpecsDialog) */
export function productWithSpecs(p: Product, specs: Specs, variantSpecs: Record<string, SpecsOverride | null>): Product {
  return {
    ...p,
    specs,
    variants: p.variants.map((v) => {
      if (!Object.hasOwn(variantSpecs, v.id)) return v;
      const o = variantSpecs[v.id];
      const { specsOverride: _old, ...rest } = v;
      return o ? { ...rest, specsOverride: o } : rest;
    }),
  };
}

/** Parte común y parte cambiada de dos textos (para resaltar el cambio) */
export function diffParts(before: string, after: string): { prefix: string; removed: string; added: string; suffix: string } {
  let i = 0;
  while (i < before.length && i < after.length && before[i] === after[i]) i++;
  let j = 0;
  while (j < before.length - i && j < after.length - i && before[before.length - 1 - j] === after[after.length - 1 - j]) j++;
  return { prefix: before.slice(0, i), removed: before.slice(i, before.length - j), added: after.slice(i, after.length - j), suffix: before.slice(before.length - j) };
}
```

> `SpecsOverride` se exporta desde `src/domain/specsEdit.ts:11` (es `NonNullable<ProductVariant['specsOverride']>`).

- [ ] **Paso 4: ejecutar los tests y comprobar que pasan**

Ejecuta: `npx vitest run tests/unit/textAlign.test.ts`
Esperado: PASS (11 tests).

- [ ] **Paso 5: commit**

```bash
git add src/domain/textAlign.ts tests/unit/textAlign.test.ts
git commit -m "feat(domain): detectar textos con valores antiguos al cambiar precio o especificaciones (ADR-040)"
```

---

### Tarea 3: el PATCH de producto acepta `texts`

**Ficheros:**
- Modificar: `src/domain/admin.ts` (interfaz `ProductPatch`, unas 77-91)
- Modificar: `src/domain/adminPolicy.ts` (`PRODUCT_PATCH_KEYS`, línea 52, y `applyProductPatch`)
- Modificar: `functions/api/admin/_lib/handlers.ts` (`patchEntry`, unas 114-118)
- Test: `tests/unit/admin-policy.test.ts`, `tests/unit/admin-handlers.test.ts`

- [ ] **Paso 1: escribir los tests que fallan**

Añade al final de `tests/unit/admin-policy.test.ts`:

```ts
import { textsOf } from '../../src/domain/textsEdit';

describe('applyProductPatch con texts (ADR-040)', () => {
  const p = makeProduct({ variants: [variant()] });
  it('aplica los textos y los describe en una línea', () => {
    const r = applyProductPatch(p, { sha: 's', texts: { ...textsOf(p), description: 'Nueva', highlights: ['A'] } });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.description).toBe('Nueva');
      expect(r.changes).toEqual(['textos: descripción, destacados']);
    }
  });
  it('rechaza la forma incorrecta y los textos que no se pueden publicar', () => {
    expect(applyProductPatch(p, { sha: 's', texts: 'x' as never })).toEqual({ ok: false, errors: ['texts debe ser un objeto'] });
    expect(applyProductPatch(p, { sha: 's', texts: { ...textsOf(p), description: '' } })).toEqual({ ok: false, errors: ['Descripción: es obligatorio'] });
  });
  it('sin cambios de texto → sin cambios', () => {
    const r = applyProductPatch(p, { sha: 's', texts: textsOf(p) });
    expect(r.ok && r.changes).toEqual([]);
  });
});
```

(Si `makeProduct` o `variant` no están ya importados en ese fichero, añádelos al `import` de `./fixtures`.)

Añade dentro de `describe('PATCH', …)` de `tests/unit/admin-handlers.test.ts`:

```ts
  it('editor cambia textos: commit con "textos: …" y la ficha pasa por el esquema', async () => {
    const texts = { ...textsOf(aguila), description: 'Bicimoto urbana.' };
    const res = await patchEntry(asEditor(), 'products', 'aguila-test', { sha: 'sha-1', texts });
    expect(res.commit?.message).toBe('chore(catalog): actualizar aguila-test por william\n\ntextos: descripción');
    expect(res.data.description).toBe('Bicimoto urbana.');
    const bad = await fails(patchEntry(asEditor(), 'products', 'aguila-test', { sha: res.sha, texts: { ...texts, subtitle: '' } }));
    expect(bad.code).toBe('validation');
  });
```

(Con `import { textsOf } from '../../src/domain/textsEdit';` arriba.)

- [ ] **Paso 2: ejecutarlos y comprobar que fallan**

Ejecuta: `npx vitest run tests/unit/admin-policy.test.ts tests/unit/admin-handlers.test.ts`
Esperado: FAIL con "campo no permitido en PATCH: texts".

- [ ] **Paso 3: implementación**

En `src/domain/admin.ts`, dentro de `ProductPatch` y después de `stock`:

```ts
  /** Textos de la moto (ADR-040); el servidor valida la ficha resultante */
  texts?: ProductTexts;
```

y arriba `import type { ProductTexts } from './textsEdit';`.

En `src/domain/adminPolicy.ts`:

```ts
import { applyTexts, parseTexts, textsChanges, textsErrors } from './textsEdit';
```

```ts
const PRODUCT_PATCH_KEYS = new Set(['sha', 'reason', 'hidden', 'prices', 'specs', 'variantSpecs', 'stock', 'texts']);
```

En `applyProductPatch`, justo antes del comentario `// La Premium nunca más barata que la Estándar`:

```ts
  // Textos (ADR-040): forma y límites aquí; el servidor revalida después la ficha completa
  if (patch.texts !== undefined) {
    const parsed = parseTexts(patch.texts, original.variants.map((v) => v.id));
    if (!parsed.ok) return { ok: false, errors: parsed.errors };
    const errs = textsErrors(parsed.value, Object.fromEntries(original.variants.map((v) => [v.id, v.name])));
    if (errs.length) return { ok: false, errors: errs };
    const next = applyTexts(value, parsed.value);
    const c = textsChanges(value, next);
    if (c.length) {
      changes.push(`textos: ${c.join(', ')}`);
      Object.assign(value, next);
      if (!next.seo) delete value.seo;
    }
  }
```

Actualiza el JSDoc de `applyProductPatch` ("Solo toca…") para que mencione `texts`.

En `functions/api/admin/_lib/handlers.ts`, sustituye el bloque de revalidación:

```ts
  // Especificaciones (ADR-032) y textos (ADR-040): la ficha resultante pasa por el mismo esquema y reglas que un PUT completo
  if ('specs' in body || 'variantSpecs' in body || 'texts' in body) {
    const checked = kind === 'products' ? parseProduct(result.value, {}) : parsePart(result.value, {});
    const msg = 'specs' in body || 'variantSpecs' in body ? `Las especificaciones de ${slug} no son válidas` : `Los textos de ${slug} no son válidos`;
    if (!checked.ok) throw validation(msg, checked.errors);
  }
```

> Ningún test fija el texto "no son válidas" (comprobado con `grep -rn "no son válidas" tests`). Concuerda el género: "Las especificaciones … no son válidas" / "Los textos … no son válidos"; usa `const msg = 'specs' in body || 'variantSpecs' in body ? `Las especificaciones de ${slug} no son válidas` : `Los textos de ${slug} no son válidos`;`.

- [ ] **Paso 4: ejecutar los tests y comprobar que pasan**

Ejecuta: `npx vitest run tests/unit/admin-policy.test.ts tests/unit/admin-handlers.test.ts && npm run check:functions`
Esperado: PASS, y `check:functions` sin errores.

- [ ] **Paso 5: commit**

```bash
git add src/domain/admin.ts src/domain/adminPolicy.ts functions/api/admin/_lib/handlers.ts tests/unit/admin-policy.test.ts tests/unit/admin-handlers.test.ts
git commit -m "feat(admin): el PATCH de producto acepta los textos de la moto (ADR-040)"
```

---

### Tarea 4: diálogo "Textos" (admin y editor)

**Ficheros:**
- Modificar: `src/islands/admin/SpecsDialog.tsx` (`useSave`, líneas 50-106)
- Crear: `src/islands/admin/TextsDialog.tsx`
- Modificar: `src/islands/admin/CatalogTable.tsx` (props y botón, líneas 14-24 y 152-155)
- Modificar: `src/islands/admin/AdminApp.tsx` (tipo `Dialog`, línea 35; `onSpecs` en la línea 424; render en la 434)
- Modificar: `src/styles/admin.css`
- Test: `tests/e2e/admin.spec.ts`

- [ ] **Paso 1: escribir el e2e que falla**

En `tests/e2e/admin.spec.ts`:
- Añade `'texts'` a `PRODUCT_PATCH_KEYS` (línea 116).
- Añade en `applyPatch`, tras el bloque de especificaciones:

```ts
  // Textos (ADR-040)
  if ('variants' in out && patch.texts && typeof patch.texts === 'object') return applyTexts(out as Product, patch.texts as ProductTexts);
```

- Añade arriba `import { applyTexts, type ProductTexts } from '../../src/domain/textsEdit';`.
- Añade este test junto al de especificaciones (línea ~1286):

```ts
  test('textos de una moto: el editor cambia descripción, destacados y SEO; viaja solo { sha, texts } (ADR-040)', async ({ page }) => {
    const { calls } = await mockApi(page, { role: 'editor' });
    await openAdmin(page);
    await page.locator('[data-admin-texts-open="aguila-test"]').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Textos: Águila Test');
    const field = (k: string) => dialog.locator(`[data-text="${k}"]`);
    await expect(field('description')).toHaveValue(products[0]!.data.description);
    await field('description').fill('');
    await dialog.getByRole('button', { name: 'Guardar textos' }).click();
    await expect(dialog.locator('[data-admin-specs-errors]')).toContainText('Descripción: es obligatorio');
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
    await field('description').fill('Bicimoto urbana de 350 W.');
    await field('highlights').fill('Motor de 350 W\nGarantía 6 meses');
    await field('seo.title').fill('Águila Test | S/ 1,200');
    await expect(dialog.locator('[data-text-count="seo.title"]')).toContainText('22/60');
    const results = await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
    await dialog.getByRole('button', { name: 'Guardar textos' }).click();
    await expect(dialog).toBeHidden();
    const body = calls.find((c) => c.method === 'PATCH')!.body as { sha: string; texts: ProductTexts };
    expect(Object.keys(body).sort()).toEqual(['sha', 'texts']);
    expect(body.texts.description).toBe('Bicimoto urbana de 350 W.');
    expect(body.texts.highlights).toEqual(['Motor de 350 W', 'Garantía 6 meses']);
    expect(body.texts.seo.title).toBe('Águila Test | S/ 1,200');
    await expect(page.locator('[data-deploy-banner]')).toBeVisible();
  });
```

- [ ] **Paso 2: comprobar que falla**

Ejecuta: `npm run build && npx playwright test tests/e2e/admin.spec.ts -g "textos de una moto"`
Esperado: FAIL, porque no encuentra `[data-admin-texts-open="aguila-test"]`.

- [ ] **Paso 3a: `useSave` exportable, con `saving` y mensaje propio**

En `src/islands/admin/SpecsDialog.tsx`, cambia la firma y el retorno de `useSave`:

```ts
export function useSave(kind: 'products' | 'repuestos', slug: string, onClose: () => void, noChange = 'Sin cambios: las especificaciones ya eran esas') {
```

```ts
      if (!result.commit) notify(noChange);
```

```ts
  return { save, setErrors, errorBox, actions, saving };
```

- [ ] **Paso 3b: crear `TextsDialog.tsx`**

```tsx
// src/islands/admin/TextsDialog.tsx
import { useState } from 'preact/hooks';
import type { Product } from '../../domain/types';
import { DESCRIPTION_MAX, descriptionLength } from '../../domain/blogRules';
import { SEO_TITLE_IDEAL, TEXT_LIMITS, textsErrors, textsFromForm, textsToForm, type TextsForm } from '../../domain/textsEdit';
import { useAdmin } from './context';
import Modal from './Modal';
import { useSave } from './SpecsDialog';

/**
 * Textos de una moto (ADR-040), para admin y editor: subtítulo, claim, descripción, descripción de cada versión,
 * destacados, tecnología, preguntas frecuentes y SEO. Solo envía PATCH { sha, texts }.
 */
interface Props {
  slug: string;
  onClose: () => void;
}

export default function TextsDialog({ slug, onClose }: Props) {
  const { catalog } = useAdmin();
  const entry = catalog.products.find((e) => e.data.slug === slug);
  if (!entry) return null;
  return <TextsEditor product={entry.data} onClose={onClose} />;
}

function move<T>(list: T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

function TextsEditor({ product, onClose }: { product: Product; onClose: () => void }) {
  const [form, setForm] = useState<TextsForm>(() => textsToForm(product));
  const { save, setErrors, errorBox, actions } = useSave('products', product.slug, onClose, 'Sin cambios: los textos ya eran esos');
  const set = <K extends keyof TextsForm>(k: K, v: TextsForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const names = Object.fromEntries(product.variants.map((v) => [v.id, v.name]));
  const seoDesc = descriptionLength(form.seo.description);

  const submit = (e: Event) => {
    e.preventDefault();
    const texts = textsFromForm(form);
    const errs = textsErrors(texts, names);
    if (errs.length) return setErrors(errs);
    void save({ texts });
  };

  const line = (label: string, key: string, value: string, onInput: (v: string) => void, max: number, required = false) => (
    <label class="field adm-form__full">
      <span class="label">
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </span>
      <input class="input" value={value} maxLength={max} required={required} onInput={(e) => onInput((e.target as HTMLInputElement).value)} data-text={key} />
    </label>
  );
  const area = (label: string, key: string, value: string, onInput: (v: string) => void, max: number, hint?: string, required = false) => (
    <label class="field adm-form__full">
      <span class="label">
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </span>
      <textarea class="textarea" value={value} maxLength={max} required={required} onInput={(e) => onInput((e.target as HTMLTextAreaElement).value)} data-text={key} />
      {hint && <span class="hint">{hint}</span>}
    </label>
  );

  return (
    <Modal title={`Textos: ${product.name}`} onClose={onClose} wide>
      <form class="adm-form" onSubmit={submit} noValidate data-admin-texts>
        <p class="hint">
          Lo que se lee en la página de la moto y en Google. Si cambias un precio o una especificación, el panel te propondrá actualizar aquí lo que diga el valor antiguo. Los campos con * son obligatorios.
        </p>
        <fieldset class="adm-fieldset">
          <legend class="label">Presentación</legend>
          {line('Subtítulo', 'subtitle', form.subtitle, (v) => set('subtitle', v), TEXT_LIMITS.subtitle, true)}
          {line('Claim', 'claim', form.claim, (v) => set('claim', v), TEXT_LIMITS.claim, true)}
          {area('Descripción', 'description', form.description, (v) => set('description', v), TEXT_LIMITS.description, undefined, true)}
          {product.variants.map((v) =>
            line(`Descripción corta de ${v.name}`, `variantDescriptions.${v.id}`, form.variantDescriptions[v.id] ?? '', (x) => set('variantDescriptions', { ...form.variantDescriptions, [v.id]: x }), TEXT_LIMITS.variantDescription),
          )}
          {area('Puntos destacados', 'highlights', form.highlights, (v) => set('highlights', v), TEXT_LIMITS.highlights * (TEXT_LIMITS.highlight + 1), `Uno por línea, máximo ${TEXT_LIMITS.highlights}.`)}
        </fieldset>

        <fieldset class="adm-fieldset">
          <legend class="label">Tecnología</legend>
          <ol class="adm-blocks">
            {form.technology.map((t, i) => (
              <li key={i} class="adm-blocks__item" data-text-block={`technology.${i}`}>
                {line(`Bloque ${i + 1}: título`, `technology.${i}.title`, t.title, (v) => set('technology', form.technology.map((x, j) => (j === i ? { ...x, title: v } : x))), TEXT_LIMITS.techTitle)}
                {area(`Bloque ${i + 1}: texto`, `technology.${i}.text`, t.text, (v) => set('technology', form.technology.map((x, j) => (j === i ? { ...x, text: v } : x))), TEXT_LIMITS.techText)}
                <div class="adm-blocks__actions">
                  <button type="button" class="btn btn--ghost btn--sm" onClick={() => set('technology', move(form.technology, i, -1))} disabled={i === 0} aria-label={`Subir bloque ${i + 1}`}>↑</button>
                  <button type="button" class="btn btn--ghost btn--sm" onClick={() => set('technology', move(form.technology, i, 1))} disabled={i === form.technology.length - 1} aria-label={`Bajar bloque ${i + 1}`}>↓</button>
                  <button type="button" class="btn btn--ghost btn--sm adm-btn-danger" onClick={() => set('technology', form.technology.filter((_, j) => j !== i))} aria-label={`Quitar bloque ${i + 1}`}>Quitar</button>
                </div>
              </li>
            ))}
          </ol>
          <button type="button" class="btn btn--secondary btn--sm" onClick={() => set('technology', [...form.technology, { title: '', text: '' }])} disabled={form.technology.length >= TEXT_LIMITS.technology}>
            Añadir bloque
          </button>
        </fieldset>

        <fieldset class="adm-fieldset">
          <legend class="label">Preguntas frecuentes de esta moto</legend>
          <ol class="adm-blocks">
            {form.faqs.map((f, i) => (
              <li key={i} class="adm-blocks__item" data-text-block={`faqs.${i}`}>
                {line(`Pregunta ${i + 1}`, `faqs.${i}.question`, f.question, (v) => set('faqs', form.faqs.map((x, j) => (j === i ? { ...x, question: v } : x))), TEXT_LIMITS.question)}
                {area(`Respuesta ${i + 1}`, `faqs.${i}.answer`, f.answer, (v) => set('faqs', form.faqs.map((x, j) => (j === i ? { ...x, answer: v } : x))), TEXT_LIMITS.answer)}
                <div class="adm-blocks__actions">
                  <button type="button" class="btn btn--ghost btn--sm" onClick={() => set('faqs', move(form.faqs, i, -1))} disabled={i === 0} aria-label={`Subir pregunta ${i + 1}`}>↑</button>
                  <button type="button" class="btn btn--ghost btn--sm" onClick={() => set('faqs', move(form.faqs, i, 1))} disabled={i === form.faqs.length - 1} aria-label={`Bajar pregunta ${i + 1}`}>↓</button>
                  <button type="button" class="btn btn--ghost btn--sm adm-btn-danger" onClick={() => set('faqs', form.faqs.filter((_, j) => j !== i))} aria-label={`Quitar pregunta ${i + 1}`}>Quitar</button>
                </div>
              </li>
            ))}
          </ol>
          <button type="button" class="btn btn--secondary btn--sm" onClick={() => set('faqs', [...form.faqs, { question: '', answer: '' }])} disabled={form.faqs.length >= TEXT_LIMITS.faqs}>
            Añadir pregunta
          </button>
        </fieldset>

        <fieldset class="adm-fieldset">
          <legend class="label">Google</legend>
          {line('Título para Google', 'seo.title', form.seo.title, (v) => set('seo', { ...form.seo, title: v }), TEXT_LIMITS.seoTitle)}
          <span class="hint" data-text-count="seo.title">
            {form.seo.title.trim().length}/{SEO_TITLE_IDEAL} caracteres{form.seo.title.trim().length > SEO_TITLE_IDEAL ? ' · Google puede cortar el final' : ''}
          </span>
          {area('Descripción para Google', 'seo.description', form.seo.description, (v) => set('seo', { ...form.seo, description: v }), TEXT_LIMITS.seoDescription)}
          <span class={`hint adm-count adm-count--${seoDesc.status}`} data-text-count="seo.description">
            {seoDesc.length}/{DESCRIPTION_MAX} caracteres · {seoDesc.message}
          </span>
        </fieldset>
        {errorBox}
        {actions('Guardar textos')}
      </form>
    </Modal>
  );
}
```

> Las clases `hint adm-count adm-count--${status}` son las del contador del blog (`BlogEditor.tsx:313`, ADR-037). El `160` del contador es `DESCRIPTION_MAX`: impórtalo de `blogRules` en vez de escribirlo.

- [ ] **Paso 3c: botón en la tabla y diálogo en AdminApp**

En `CatalogTable.tsx`, añade a `Props`:

```ts
  /** Textos de la moto (admin y editor, ADR-040); solo productos */
  onTexts: (slug: string) => void;
```

y recíbelo en la firma: `({ kind, entries, total, admin, onEdit, onDelete, onSpecs, onTexts }: Props)`. Después del botón Especificaciones:

```tsx
                  {isProduct && (
                    <button type="button" class="btn btn--secondary btn--sm" onClick={() => onTexts(d.slug)} aria-label={`Textos de ${d.name}`} data-admin-texts-open={d.slug}>
                      Textos
                    </button>
                  )}
```

En `AdminApp.tsx`:
- Añade al tipo `Dialog`: `| { type: 'texts'; slug: string }`.
- Pasa `onTexts={(slug) => setDialog({ type: 'texts', slug })}` junto a `onSpecs`.
- Debajo del render de `SpecsDialog`, añade:

```tsx
        {dialog?.type === 'texts' && <TextsDialog slug={dialog.slug} onClose={() => setDialog(null)} />}
```

- Importa `import TextsDialog from './TextsDialog';`.

En `src/styles/admin.css`, al final:

```css
/* Diálogo Textos (ADR-040): bloques de tecnología y preguntas */
.adm-blocks { list-style: none; margin: 0 0 var(--s-3); padding: 0; display: grid; gap: var(--s-3); }
.adm-blocks__item { border: 1px solid var(--border); border-radius: var(--r-md); padding: var(--s-3); display: grid; gap: var(--s-2); }
.adm-blocks__actions { display: flex; gap: var(--s-2); justify-content: flex-end; }
```

> Tokens comprobados en `src/styles/tokens.css`: espaciado `--s-1…--s-24`, `--border`, radios `--r-sm/md/lg`, `--danger` y `--success`.

- [ ] **Paso 4: comprobar que pasa**

Ejecuta: `npm run check && npm run build && npx playwright test tests/e2e/admin.spec.ts -g "textos de una moto|editor:"`
Esperado: PASS. Los tests de editor existentes siguen en verde.

- [ ] **Paso 5: commit**

```bash
git add src/islands/admin src/styles/admin.css tests/e2e/admin.spec.ts
git commit -m "feat(admin): diálogo Textos de cada moto para admin y editor (ADR-040)"
```

---

### Tarea 5: paso "Revisa los textos" al guardar especificaciones

**Ficheros:**
- Crear: `src/islands/admin/TextReview.tsx`
- Modificar: `src/islands/admin/SpecsDialog.tsx` (`ProductSpecs`, líneas 180-215 y su `return`)
- Modificar: `src/styles/admin.css`
- Test: `tests/e2e/admin.spec.ts`

- [ ] **Paso 1: escribir el e2e que falla**

```ts
  test('al cambiar la potencia, "Revisa los textos" propone las frases con 350 W; desmarcar una envía un único PATCH (ADR-040)', async ({ page }) => {
    const { calls } = await mockApi(page, { role: 'editor' });
    await openAdmin(page);
    await page.locator('[data-admin-specs-open="aguila-test"]').click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('[data-spec="powerW"]').fill('400');
    await dialog.locator('[data-spec="features"]').fill('Motor de 350 W\nAlarma');
    await dialog.getByRole('button', { name: 'Guardar especificaciones' }).click();
    const review = dialog.locator('[data-admin-review]');
    await expect(review).toContainText('Potencia: 350 W → 400 W');
    await expect(review.locator('[data-review-item]')).toHaveCount(2); // descripción corta de Estándar y característica 1
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
    const results = await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
    await review.locator('[data-review-item="features.0"]').uncheck();
    await review.locator('[data-review-apply]').click();
    await expect(dialog).toBeHidden();
    const patches = calls.filter((c) => c.method === 'PATCH');
    expect(patches).toHaveLength(1);
    const body = patches[0]!.body as { specs: Product['specs']; texts: ProductTexts };
    expect(Object.keys(body).sort()).toEqual(['sha', 'specs', 'texts', 'variantSpecs']);
    expect(body.specs.powerW).toBe(400);
    expect(body.specs.features).toEqual(['Motor de 350 W', 'Alarma']);
    expect(body.texts.variantDescriptions).toEqual({ estandar: '400 W · 48V 12Ah', premium: '500 W · 48V 20Ah' });
  });

  test('"Volver" desde "Revisa los textos" vuelve al formulario sin guardar (ADR-040)', async ({ page }) => {
    const { calls } = await mockApi(page, { role: 'editor' });
    await openAdmin(page);
    await page.locator('[data-admin-specs-open="aguila-test"]').click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('[data-spec="powerW"]').fill('400');
    await dialog.getByRole('button', { name: 'Guardar especificaciones' }).click();
    await dialog.getByRole('button', { name: 'Volver' }).click();
    await expect(dialog.locator('[data-spec="powerW"]')).toHaveValue('400');
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
  });
```

- [ ] **Paso 2: comprobar que fallan**

Ejecuta: `npm run build && npx playwright test tests/e2e/admin.spec.ts -g "Revisa los textos"`
Esperado: FAIL, porque no aparece `[data-admin-review]` y el PATCH sale directo.

- [ ] **Paso 3a: crear `TextReview.tsx`**

```tsx
// src/islands/admin/TextReview.tsx
import { diffParts, type Mention } from '../../domain/textAlign';

/**
 * Paso "Revisa los textos" (ADR-040): frases de la moto que todavía dicen el valor antiguo, con el cambio
 * resaltado y una casilla marcada por defecto. Lo usan Especificaciones y el precio de la tabla.
 */
interface Props {
  changes: string[];
  mentions: Mention[];
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onSaveSelected: () => void;
  onSaveOnly: () => void;
  onBack: () => void;
  saving: boolean;
}

export default function TextReview({ changes, mentions, selected, onToggle, onSaveSelected, onSaveOnly, onBack, saving }: Props) {
  return (
    <div class="adm-review" data-admin-review>
      <p>
        Has cambiado <strong>{changes.join('; ')}</strong>. Estos textos de la moto todavía dicen el valor antiguo. Marca los que quieras actualizar a la vez:
      </p>
      <ul class="adm-review__list">
        {mentions.map((m) => {
          const d = diffParts(m.before, m.after);
          return (
            <li key={m.id} class="adm-review__item">
              <label class="adm-review__check">
                <input type="checkbox" checked={selected.has(m.id)} onChange={() => onToggle(m.id)} data-review-item={m.id} />
                <strong>{m.label}</strong>
              </label>
              <p class="adm-review__text">
                <span class="visually-hidden">{`Cambia «${d.removed}» por «${d.added}»: `}</span>
                {d.prefix}
                <del>{d.removed}</del>
                <ins>{d.added}</ins>
                {d.suffix}
              </p>
            </li>
          );
        })}
      </ul>
      <div class="adm-form__actions">
        <button type="button" class="btn btn--ghost" onClick={onBack} disabled={saving}>
          Volver
        </button>
        <button type="button" class="btn btn--secondary" onClick={onSaveOnly} disabled={saving} data-review-only>
          Guardar solo el dato
        </button>
        <button type="button" class="btn btn--primary" onClick={onSaveSelected} disabled={saving || selected.size === 0} data-review-apply>
          {saving ? 'Guardando…' : 'Guardar con los textos marcados'}
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Paso 3b: integrarlo en `ProductSpecs`**

En `SpecsDialog.tsx`, imports:

```ts
import type { Specs } from '../../domain/types';
import { applyMentions, docOf, findMentions, productWithSpecs, valueChanges, type Mention } from '../../domain/textAlign';
import TextReview from './TextReview';
```

Dentro de `ProductSpecs`:

```tsx
  const { save, setErrors, errorBox, actions, saving } = useSave('products', product.slug, onClose);
  const names = Object.fromEntries(product.variants.map((v) => [v.id, v.name]));
  type Body = { specs: Specs; variantSpecs: Record<string, SpecsOverride | null> };
  const [review, setReview] = useState<{ body: Body; changes: string[]; mentions: Mention[]; selected: Set<string> } | null>(null);
```

En `submit`, sustituye `void save({ specs: base.value, variantSpecs });` por:

```ts
    const body: Body = { specs: base.value, variantSpecs };
    const changes = valueChanges(product, productWithSpecs(product, base.value, variantSpecs));
    const mentions = findMentions(docOf(product, base.value.features), changes, names);
    if (mentions.length) return setReview({ body, changes: changes.map((c) => c.label), mentions, selected: new Set(mentions.map((m) => m.id)) });
    void save(body);
```

Añade:

```tsx
  const saveReviewed = (apply: boolean) => {
    if (!review) return;
    if (!apply) return void save(review.body);
    const picked = review.mentions.filter((m) => review.selected.has(m.id));
    const doc = applyMentions(docOf(product, review.body.specs.features), review.mentions, review.selected);
    const texts = picked.some((m) => !m.id.startsWith('features.')) ? { texts: doc.texts } : {};
    void save({ ...review.body, specs: { ...review.body.specs, features: doc.features }, ...texts });
  };
  const toggle = (id: string) =>
    setReview((r) => {
      if (!r) return r;
      const selected = new Set(r.selected);
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      return { ...r, selected };
    });
```

En el `return`, dentro de `<Modal …>`, envuelve el formulario actual:

```tsx
      {review ? (
        <>
          {errorBox}
          <TextReview changes={review.changes} mentions={review.mentions} selected={review.selected} onToggle={toggle} onSaveSelected={() => saveReviewed(true)} onSaveOnly={() => saveReviewed(false)} onBack={() => setReview(null)} saving={saving} />
        </>
      ) : (
        <form …>{/* formulario actual, sin cambios */}</form>
      )}
```

> El formulario conserva lo escrito al volver porque `form` y `overrides` viven en el estado de `ProductSpecs` y no se desmontan. Si el `<form>` tuviera estado propio en hijos, ocúltalo con `hidden` en vez de desmontarlo.

Estilos al final de `src/styles/admin.css`:

```css
/* Revisa los textos (ADR-040) */
.adm-review__list { list-style: none; margin: var(--s-3) 0; padding: 0; display: grid; gap: var(--s-3); }
.adm-review__item { border: 1px solid var(--border); border-radius: var(--r-md); padding: var(--s-3); }
.adm-review__check { display: flex; gap: var(--s-2); align-items: center; }
.adm-review__text { margin: var(--s-2) 0 0; }
.adm-review__text del { text-decoration: line-through; color: var(--danger); }
.adm-review__text ins { text-decoration: none; font-weight: 600; color: var(--success); }
```

(Comprueba el contraste de `--danger` y `--success` sobre el fondo del diálogo con el axe del e2e.)

- [ ] **Paso 4: comprobar que pasa**

Ejecuta: `npm run check && npm run build && npx playwright test tests/e2e/admin.spec.ts -g "especificaciones|Revisa los textos"`
Esperado: PASS, y el test de especificaciones de ADR-032 sigue en verde (su cambio de autonomía 75 no aparece en ningún texto del fixture).

- [ ] **Paso 5: commit**

```bash
git add src/islands/admin src/styles/admin.css tests/e2e/admin.spec.ts
git commit -m "feat(admin): \"Revisa los textos\" al guardar especificaciones (ADR-040)"
```

---

### Tarea 6: "Revisa los textos" al cambiar un precio en la tabla

**Ficheros:**
- Modificar: `src/islands/admin/CatalogTable.tsx`
- Test: `tests/e2e/admin.spec.ts`

- [ ] **Paso 1: escribir el e2e que falla**

```ts
  test('un precio que sale en los textos abre "Revisa los textos"; "Guardar solo el dato" envía solo el precio (ADR-040)', async ({ page }) => {
    const { calls } = await mockApi(page, { role: 'editor' });
    await openAdmin(page);
    await page.locator('[data-admin-texts-open="aguila-test"]').click();
    const texts = page.getByRole('dialog');
    await texts.locator('[data-text="seo.title"]').fill('Águila Test | S/ 1,200');
    await texts.getByRole('button', { name: 'Guardar textos' }).click();
    await expect(texts).toBeHidden();
    await page.locator('[data-price-input="aguila-test:estandar"]').fill('1300');
    await page.locator('[data-price-save="aguila-test:estandar"]').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Revisa los textos: Águila Test');
    await expect(dialog.locator('[data-review-item="seo.title"]')).toBeChecked();
    await dialog.locator('[data-review-only]').click();
    await expect(dialog).toBeHidden();
    const last = calls.filter((c) => c.method === 'PATCH').at(-1)!;
    expect(last.body).toEqual({ sha: expect.any(String), prices: { estandar: 130000 } });
    await expect(page.locator('[data-price-cell="aguila-test:estandar"]')).toContainText('S/ 1,300');
  });

  test('con "Guardar con los textos marcados" el precio y el SEO viajan juntos (ADR-040)', async ({ page }) => {
    const { calls } = await mockApi(page, { role: 'editor' });
    await openAdmin(page);
    await page.locator('[data-admin-texts-open="aguila-test"]').click();
    await page.getByRole('dialog').locator('[data-text="seo.title"]').fill('Águila Test | S/ 1,200');
    await page.getByRole('dialog').getByRole('button', { name: 'Guardar textos' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.locator('[data-price-input="aguila-test:estandar"]').fill('1300');
    await page.locator('[data-price-save="aguila-test:estandar"]').click();
    await page.getByRole('dialog').locator('[data-review-apply]').click();
    await expect(page.getByRole('dialog')).toBeHidden();
    const last = calls.filter((c) => c.method === 'PATCH').at(-1)!.body as { prices: unknown; texts: ProductTexts };
    expect(last.prices).toEqual({ estandar: 130000 });
    expect(last.texts.seo.title).toBe('Águila Test | S/ 1,300');
  });
```

- [ ] **Paso 2: comprobar que fallan**

Ejecuta: `npm run build && npx playwright test tests/e2e/admin.spec.ts -g "un precio que sale|precio y el SEO"`
Esperado: FAIL, porque no sale ningún diálogo y el PATCH va directo.

- [ ] **Paso 3: implementación en `CatalogTable.tsx`**

Imports:

```ts
import { useRef, useState } from 'preact/hooks';
import type { Specs } from '../../domain/types';
import type { ProductTexts } from '../../domain/textsEdit';
import { applyMentions, docOf, findMentions, valueChanges, type Mention } from '../../domain/textAlign';
import Modal from './Modal';
import TextReview from './TextReview';
```

Amplía el tipo del cuerpo de `patch`:

```ts
  type PatchBody = { prices?: Record<string, number>; price?: number; hidden?: boolean; stock?: Record<string, number | null> | number | null; texts?: ProductTexts; specs?: Specs };
  const patch = (slug: string, body: PatchBody): Promise<void> => {
```

y actualiza el comentario "Exactamente { sha, prices | price | hidden | stock }" para que incluya `texts | specs`.

Saca `handleError` de `useAdmin()` (`const { api, applyWrite, latestSha, handleError } = useAdmin();`) y añade el estado y la lógica:

```tsx
  const [review, setReview] = useState<{
    product: Product;
    body: PatchBody;
    changes: string[];
    mentions: Mention[];
    selected: Set<string>;
    done: () => void;
    saving: boolean;
    error: string | null;
  } | null>(null);

  /** Precio de una versión: si algún texto de la moto dice el precio antiguo, primero "Revisa los textos" (ADR-040) */
  const savePrice = (p: Product, variantId: string, cents: number): Promise<void> => {
    const body: PatchBody = { prices: { [variantId]: cents } };
    const after: Product = { ...p, variants: p.variants.map((v) => (v.id === variantId ? { ...v, price: { ...v.price, amount: cents } } : v)) };
    const changes = valueChanges(p, after);
    const mentions = findMentions(docOf(p), changes, Object.fromEntries(p.variants.map((v) => [v.id, v.name])));
    if (!mentions.length) return patch(p.slug, body);
    // La celda espera a que se elija: guardar (con o sin textos) o volver (el precio sigue escrito, sin guardar)
    return new Promise<void>((resolve) =>
      setReview({ product: p, body, changes: changes.map((c) => c.label), mentions, selected: new Set(mentions.map((m) => m.id)), done: resolve, saving: false, error: null }),
    );
  };

  const finishReview = async (apply: boolean) => {
    if (!review || review.saving) return;
    const r = review;
    let body = r.body;
    if (apply) {
      const picked = r.mentions.filter((m) => r.selected.has(m.id));
      const doc = applyMentions(docOf(r.product), r.mentions, r.selected);
      body = {
        ...body,
        ...(picked.some((m) => !m.id.startsWith('features.')) ? { texts: doc.texts } : {}),
        ...(picked.some((m) => m.id.startsWith('features.')) ? { specs: { ...r.product.specs, features: doc.features } } : {}),
      };
    }
    setReview({ ...r, saving: true, error: null });
    try {
      await patch(r.product.slug, body);
      setReview(null);
      r.done();
    } catch (err) {
      setReview({ ...r, saving: false, error: handleError(err) });
    }
  };

  const closeReview = () => {
    if (review?.saving) return;
    review?.done();
    setReview(null);
  };

  const toggleReview = (id: string) =>
    setReview((r) => {
      if (!r) return r;
      const selected = new Set(r.selected);
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      return { ...r, selected };
    });
```

En la `PriceCell` de productos, cambia `onSave={(cents) => patch(p.slug, { prices: { [v.id]: cents } })}` por `onSave={(cents) => savePrice(p, v.id, cents)}`.

Envuelve el `return` final de la tabla en un fragmento y añade el diálogo tras el `<div class="table-wrap …">`:

```tsx
      {review && (
        <Modal title={`Revisa los textos: ${review.product.name}`} onClose={closeReview} wide>
          {review.error && (
            <div class="adm-errors" role="alert">
              <strong>No se ha guardado:</strong> {review.error}
            </div>
          )}
          <TextReview
            changes={review.changes}
            mentions={review.mentions}
            selected={review.selected}
            onToggle={toggleReview}
            onSaveSelected={() => void finishReview(true)}
            onSaveOnly={() => void finishReview(false)}
            onBack={closeReview}
            saving={review.saving}
          />
        </Modal>
      )}
```

> `useState` va antes del `return` temprano de "sin resultados" (las reglas de los hooks lo exigen). Pon el `useState` del `review` junto al `useRef` de `queues`.

- [ ] **Paso 4: comprobar que pasa**

Ejecuta: `npm run check && npm run build && npx playwright test tests/e2e/admin.spec.ts`
Esperado: PASS el fichero entero. Los tests de precio existentes no cambian porque el fixture no lleva precios en sus textos.

- [ ] **Paso 5: commit**

```bash
git add src/islands/admin/CatalogTable.tsx tests/e2e/admin.spec.ts
git commit -m "feat(admin): \"Revisa los textos\" al cambiar un precio en la tabla (ADR-040)"
```

---

### Tarea 7: ADR-040, guía del panel y verificación completa

**Ficheros:**
- Modificar: `docs/21-decisions.md` (al final)
- Modificar: `docs/24-guia-administrador.md` (sección nueva 4d, tras la 4c; y la tabla de la sección 2 si enumera permisos)

- [ ] **Paso 1: ADR-040**

Añade al final de `docs/21-decisions.md`:

```markdown
## ADR-040 — Textos de cada moto en el panel y aviso "Revisa los textos"

**Fecha:** 2026-11-29 · **Estado:** aceptada

**Contexto.** El panel dejaba al editor cambiar precio y especificaciones, pero no los textos. El 2026-11-28 la Titan Rhino pasó a S/ 2,800 y 1,000 W y quedaron unos 15 textos con los valores antiguos (ADR-038). Diego: lo que se cambia por el panel tiene que quedar alineado, y el texto de cada moto también tiene que poder cambiarse.

**Decisión.**
- **Diálogo Textos** en cada moto, para admin y editor: subtítulo, claim, descripción, descripción de cada versión, destacados, tecnología, preguntas frecuentes de la moto y título/descripción para Google.
- Lógica en `src/domain/textsEdit.ts`. Abrir y guardar sin tocar nada no cambia la ficha; hay un test por cada moto real.
- **Revisa los textos.** Al guardar especificaciones o un precio, `src/domain/textAlign.ts` busca en los textos (y en las características) las formas habituales del valor antiguo:
  - precio, potencia, velocidad, autonomía, batería, kWh, carga máxima, horas de carga y garantía;
  - solo números completos, y propone el valor nuevo con el formato de la web;
  - cada frase lleva su casilla, y datos y textos van en un solo PATCH, es decir, un commit.
- `PATCH` de producto con `texts`: el servidor comprueba la forma y los límites (`parseTexts`, `textsErrors`) y revalida la ficha con el esquema.

**Fuera del alcance.** Categorías, FAQs generales y blog: los alinea el desarrollador al traer cambios del panel (ADR-038).

**Consecuencias.** El editor puede cambiar textos públicos y el SEO de las motos; queda en el historial con la lista de lo cambiado ("textos: descripción, SEO"). Las formas que no reconoce (por ejemplo "entre 35 y 40 km") hay que repasarlas a mano en "Textos".
```

- [ ] **Paso 2: guía**

Añade tras la sección 4c de `docs/24-guia-administrador.md`:

```markdown
## 4d. Textos de cada moto (administrador y editor)

En cada moto hay un botón **Textos**. Ahí se cambia lo que se lee en su página y en Google: subtítulo, claim, descripción, la descripción corta de cada versión, los puntos destacados (uno por línea), los bloques de **Tecnología**, las **preguntas frecuentes** de esa moto y el **título y la descripción para Google** (con contador: el título conviene que no pase de 60 caracteres y la descripción, de 160). Pulsa **Guardar textos**.

**Si cambias un precio o una especificación**, el panel busca en los textos de esa moto el valor antiguo (por ejemplo "800 W" o "S/ 2,700") y, antes de guardar, te enseña **Revisa los textos**: cada frase con el cambio resaltado y una casilla marcada. Desmarca lo que no quieras cambiar y pulsa **Guardar con los textos marcados**; o **Guardar solo el dato** si prefieres repasarlos tú en **Textos**. Todo se publica de una vez. Si una frase dice el valor de otra forma ("entre 35 y 40 km"), el panel no la encuentra: revísala en **Textos**.
```

- [ ] **Paso 3: verificación completa**

Ejecuta: `npm run check && npm run build && npm test && npx playwright test`
Esperado: `astro check` con 0 errores; el build termina con "✓ CSP…" (no se tocan `<script>` de `.astro`); todos los unitarios y e2e en verde.

Comprueba también la guía en `/admin/ayuda`: `npm run build` la compila desde `docs/24` y no da error.

- [ ] **Paso 4: commit**

```bash
git add docs/21-decisions.md docs/24-guia-administrador.md
git commit -m "docs: ADR-040 y guía de Textos y Revisa los textos"
```

---

## Autorrevisión (hecha al escribir el plan)

- **Spec A.1, el diálogo:** tareas 1 y 4. **A.2, el aviso:** tareas 2, 5 y 6. **A.3, el servidor:** tarea 3. **Tests de A:** tareas 1-6. **Documentación:** tarea 7.
- **Contadores:** el título usa `SEO_TITLE_IDEAL` = 60 y la descripción reutiliza `descriptionLength` (ADR-037), como pide el spec.
- **Nombres coherentes en todas las tareas:** `ProductTexts`, `TextsForm`, `textsOf`, `applyTexts`, `parseTexts`, `textsErrors`, `textsChanges`, `textsToForm`, `textsFromForm`, `ValueChange`, `Mention`, `TextDoc`, `valueChanges`, `applyValueChanges`, `docOf`, `findMentions`, `applyMentions`, `productWithSpecs`, `diffParts`, `useSave(…, noChange)` → `{ save, setErrors, errorBox, actions, saving }`.
- **Comprobado al escribir el plan:** tokens CSS, clases del contador del blog, que ningún test fija "no son válidas" y el export de `SpecsOverride`.
