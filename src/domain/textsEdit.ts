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
/**
 * Caracteres de control, invisibles de dirección y de ancho cero, incluido el guion blando (no tabulador ni
 * saltos): ensucian el JSON y la página. Misma regla que HIDDEN en contactSettings.ts.
 */
const HIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/;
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
      const d = oneLine(Object.hasOwn(t.variantDescriptions, v.id) ? t.variantDescriptions[v.id]! : (v.description ?? ''));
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
  const errors = Object.keys(raw)
    .filter((k) => !TEXT_KEYS.has(k))
    .map((k) => `campo no permitido en texts: ${k}`);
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
  if (errors.length) return { ok: false, errors };
  // Copia con solo las claves conocidas: nada de lo que traiga de más el cuerpo llega a la ficha
  const r = raw as unknown as ProductTexts;
  return {
    ok: true,
    value: {
      subtitle: r.subtitle,
      claim: r.claim,
      description: r.description,
      variantDescriptions: Object.fromEntries(Object.entries(r.variantDescriptions)),
      highlights: [...r.highlights],
      technology: r.technology.map(({ title, text }) => ({ title, text })),
      faqs: r.faqs.map(({ question, answer }) => ({ question, answer })),
      seo: { title: r.seo.title, description: r.seo.description },
    },
  };
}

/** Errores en llano (obligatorios y máximos); [] si se puede guardar */
export function textsErrors(t: ProductTexts, variantNames: Record<string, string>): string[] {
  const L = TEXT_LIMITS;
  const e: string[] = [];
  // Se mide el texto tal como se guardará (applyTexts colapsa espacios y normaliza saltos)
  const clean = (v: string, multiline: boolean) => (multiline ? block(v) : oneLine(v));
  const req = (v: string, label: string, max: number, multiline = false) => {
    const s = clean(v, multiline);
    if (HIDDEN.test(s)) e.push(`${label}: tiene caracteres no permitidos`);
    else if (!s) e.push(`${label}: es obligatorio`);
    else if (s.length > max) e.push(`${label}: máximo ${max} caracteres`);
  };
  const opt = (v: string, label: string, max: number, multiline = false) => {
    const s = clean(v, multiline);
    if (HIDDEN.test(s)) e.push(`${label}: tiene caracteres no permitidos`);
    else if (s.length > max) e.push(`${label}: máximo ${max} caracteres`);
  };
  req(t.subtitle, 'Subtítulo', L.subtitle);
  req(t.claim, 'Eslogan', L.claim);
  req(t.description, 'Descripción', L.description, true);
  for (const [id, d] of Object.entries(t.variantDescriptions)) opt(d, `Descripción corta de ${variantNames[id] ?? id}`, L.variantDescription);
  // Destacados: uno por línea del cuadro "Puntos destacados"; el error dice la línea que se ve (las vacías cuentan)
  if (t.highlights.filter((h) => h.trim()).length > L.highlights) e.push(`Puntos destacados: máximo ${L.highlights}`);
  t.highlights.forEach((h, i) => {
    if (h.trim()) opt(h, `Puntos destacados, línea ${i + 1}`, L.highlight);
  });
  // Bloques y preguntas: se numeran con su posición en el formulario (los vacíos se ignoran pero cuentan)
  // y con la misma etiqueta que la pantalla, para que el error señale el campo que se ve
  if (t.technology.filter((x) => x.title.trim() || x.text.trim()).length > L.technology) e.push(`Tecnología: máximo ${L.technology} bloques`);
  t.technology.forEach((x, i) => {
    if (!x.title.trim() && !x.text.trim()) return;
    req(x.title, `Título del bloque ${i + 1}`, L.techTitle);
    req(x.text, `Texto del bloque ${i + 1}`, L.techText, true);
  });
  if (t.faqs.filter((f) => f.question.trim() || f.answer.trim()).length > L.faqs) e.push(`Preguntas frecuentes: máximo ${L.faqs}`);
  t.faqs.forEach((f, i) => {
    if (!f.question.trim() && !f.answer.trim()) return;
    req(f.question, `Pregunta ${i + 1}`, L.question);
    req(f.answer, `Respuesta ${i + 1}`, L.answer, true);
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
  if (before.claim !== after.claim) out.push('eslogan');
  if (before.description !== after.description) out.push('descripción');
  for (const v of after.variants) {
    const b = before.variants.find((x) => x.id === v.id);
    if ((b?.description ?? '') !== (v.description ?? '')) out.push(`descripción de ${v.name}`);
  }
  if (!same(before.highlights, after.highlights)) out.push('destacados');
  if (!same(before.technology, after.technology)) out.push('tecnología');
  if (!same(before.faqs, after.faqs)) out.push('preguntas frecuentes');
  if ((before.seo?.title ?? '') !== (after.seo?.title ?? '') || (before.seo?.description ?? '') !== (after.seo?.description ?? '')) out.push('SEO');
  return out;
}

export function textsToForm(p: Product): TextsForm {
  const t = textsOf(p);
  return { ...t, highlights: t.highlights.join('\n') };
}

export function textsFromForm(f: TextsForm): ProductTexts {
  return { ...f, highlights: f.highlights.split('\n') };
}
