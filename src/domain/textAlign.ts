// src/domain/textAlign.ts
import { formatMoney } from './money';
import { batteryLabel, chargeLabel, effectiveSpecs, rangeLabel } from './product';
import type { SpecsOverride } from './specsEdit';
import { textsOf, type ProductTexts } from './textsEdit';
import type { Money, Product, Specs } from './types';

/**
 * Aviso "Revisa los textos" (ADR-040): al cambiar un precio o una especificación desde el panel,
 * qué textos de la moto todavía dicen el valor antiguo y cómo quedarían. Puro.
 */

/** Un valor que cambia; cada par es una forma de escribirlo ("800 W", "800W") y su sustituta */
export interface ValueChange {
  label: string;
  pairs: { from: string; to: string }[];
}

/** Textos de la moto más sus características (que viven en specs y, por versión, en specsOverride) */
export interface TextDoc {
  texts: ProductTexts;
  features: string[];
  /** versión → sus características propias; solo las versiones con `specsOverride.features` */
  variantFeatures: Record<string, string[]>;
}

export interface Mention {
  /** Ruta del campo: "description", "highlights.0", "technology.1.text", "seo.title", "features.2", "variantFeatures.premium.0"… */
  id: string;
  label: string;
  before: string;
  after: string;
}

const grouped = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
/** "1,000.5" ↔ "1.000,5": el número escrito con coma decimal */
const swapSeparators = (s: string) => s.replace(/[.,]/g, (c) => (c === '.' ? ',' : '.'));
/** Formas de escribir un número, cada una con la del número nuevo en el mismo estilo: "1,000" y "1000"; "1.2" y "1,2" */
const numForms = (old: number, next: number): { from: string; to: string }[] => {
  const forms = [
    { from: grouped(old), to: grouped(next) },
    { from: String(old), to: grouped(next) },
  ];
  if (!Number.isInteger(old)) forms.push({ from: String(old).replace('.', ','), to: swapSeparators(grouped(next)) });
  return forms;
};
const withUnit = (old: number, next: number, unit: string) =>
  numForms(old, next).flatMap(({ from, to }) => [
    { from: `${from} ${unit}`, to: `${to} ${unit}` },
    { from: `${from}${unit}`, to: `${to}${unit}` },
  ]);

function numberChange(label: string, before: number | undefined, after: number | undefined, unit: string): ValueChange | null {
  if (before === undefined || after === undefined || before === after) return null;
  return { label: `${label}: ${grouped(before)} ${unit} → ${grouped(after)} ${unit}`, pairs: withUnit(before, after, unit) };
}

function rangePairs(b: Specs, a: Specs): { from: string; to: string }[] {
  const to = rangeLabel(a);
  const [min, max] = [b.rangeMinKm, b.rangeKm];
  const [min2, max2] = [a.rangeMinKm, a.rangeKm];
  const ranged2 = Boolean(min2 && min2 !== max2);
  const forms =
    min && min !== max
      ? [
          { from: `${min}-${max} km`, to },
          { from: `${min}–${max} km`, to },
          { from: `${min} - ${max} km`, to },
          { from: `entre ${min} y ${max} km`, to: ranged2 ? `entre ${min2} y ${max2} km` : to },
          { from: `${min} a ${max} km`, to: ranged2 ? `${min2} a ${max2} km` : to },
        ]
      : [{ from: `${max} km`, to }];
  return forms.flatMap((p) => [p, { from: p.from.replace(/ km$/, 'km'), to: p.to.replace(/ km$/, 'km') }]);
}

function rangeChange(b: Specs, a: Specs): ValueChange | null {
  if (rangeLabel(b) === rangeLabel(a)) return null;
  return { label: `Autonomía: ${rangeLabel(b)} → ${rangeLabel(a)}`, pairs: rangePairs(b, a) };
}

const voltPairs = (V: number, V2: number) => [
  { from: `${V} V`, to: `${V2} V` },
  { from: `${V}V`, to: `${V2}V` },
];
const ahPairs = (Ah: number, Ah2: number) => [
  { from: `${Ah} Ah`, to: `${Ah2} Ah` },
  { from: `${Ah}Ah`, to: `${Ah2}Ah` },
];
const batteryPairs = (b: Specs, a: Specs) => [
  { from: `${b.battery.voltage}V ${b.battery.capacityAh}Ah`, to: `${a.battery.voltage}V ${a.battery.capacityAh}Ah` },
  { from: `${b.battery.voltage} V ${b.battery.capacityAh} Ah`, to: `${a.battery.voltage} V ${a.battery.capacityAh} Ah` },
];

function batteryChange(b: Specs, a: Specs): ValueChange | null {
  const [V, Ah, V2, Ah2] = [b.battery.voltage, b.battery.capacityAh, a.battery.voltage, a.battery.capacityAh];
  if (V === V2 && Ah === Ah2) return null;
  // Sueltos solo si cambia ese valor; el par completo, más largo, gana al sustituir
  const pairs = [...batteryPairs(b, a), ...(V !== V2 ? voltPairs(V, V2) : []), ...(Ah !== Ah2 ? ahPairs(Ah, Ah2) : [])];
  return { label: `Batería: ${batteryLabel(b)} → ${batteryLabel(a)}`, pairs };
}

function chargePairs(b: Specs, a: Specs): { from: string; to: string }[] {
  const [b1, b2] = b.battery.chargeHours;
  const [a1, a2] = a.battery.chargeHours;
  const to = a1 === a2 ? `${a1}` : `${a1}-${a2}`;
  const froms = b1 === b2 ? [`${b1}`] : [`${b1}-${b2}`, `${b1}–${b2}`];
  return froms.flatMap((from) => [
    { from: `${from} horas`, to: `${to} horas` },
    { from: `${from} h`, to: `${to} h` },
    { from: `${from}h`, to: `${to}h` },
  ]);
}

function chargeChange(b: Specs, a: Specs): ValueChange | null {
  if (chargeLabel(b) === chargeLabel(a)) return null;
  return { label: `Carga: ${chargeLabel(b)} → ${chargeLabel(a)}`, pairs: chargePairs(b, a) };
}

/** Magnitudes numéricas sueltas de la ficha: etiqueta, valor y unidad */
const numericSpecs = (s: Specs): [string, number | undefined, string][] => [
  ['Potencia', s.powerW, 'W'],
  ['Velocidad máxima', s.topSpeedKmh, 'km/h'],
  ['Capacidad', s.battery.capacityKwh, 'kWh'],
  ['Carga máxima', s.maxLoadKg, 'kg'],
  ['Garantía', s.warrantyMonths, 'meses'],
];

function specChanges(b: Specs, a: Specs): ValueChange[] {
  const [power, speed, kwh, load, warranty] = numericSpecs(b).map(([label, x, unit], i) => numberChange(label, x, numericSpecs(a)[i]![1], unit));
  return [power, speed, rangeChange(b, a), batteryChange(b, a), kwh, load, chargeChange(b, a), warranty].filter((c): c is ValueChange => c !== null);
}

/** Formas de los valores que una versión mantiene: el texto puede estar describiéndola */
function keptForms(b: Specs, a: Specs): string[] {
  const after = numericSpecs(a);
  const out = numericSpecs(b).flatMap(([, x, unit], i) => (x !== undefined && x === after[i]![1] ? withUnit(x, x, unit) : []));
  const [V, Ah] = [b.battery.voltage, b.battery.capacityAh];
  if (V === a.battery.voltage) out.push(...voltPairs(V, V));
  if (Ah === a.battery.capacityAh) out.push(...ahPairs(Ah, Ah));
  if (V === a.battery.voltage && Ah === a.battery.capacityAh) out.push(...batteryPairs(b, b));
  if (rangeLabel(b) === rangeLabel(a)) out.push(...rangePairs(b, b));
  if (chargeLabel(b) === chargeLabel(a)) out.push(...chargePairs(b, b));
  return out.map((p) => p.from);
}

function pricePairs(old: Money, next: Money): { from: string; to: string }[] {
  const to = formatMoney(next);
  const soles = old.amount / 100;
  // "2,700" y "2700"; con céntimos también "2,799.50" (como formatMoney) y "2799.50"
  const cents = Number.isInteger(soles) ? [] : [formatMoney(old).slice('S/ '.length), soles.toFixed(2)];
  return [...new Set([grouped(soles), String(soles), ...cents])].flatMap((n) => [
    { from: `S/ ${n}`, to },
    { from: `S/${n}`, to: to.replace('S/ ', 'S/') },
  ]);
}

/**
 * Valores que cambian entre dos versiones de la ficha: precios y especificaciones de cada versión tal como se
 * ven (effectiveSpecs ya hereda la ficha; un cambio en la ficha que todas las versiones sobrescriben no se ve).
 * Se descarta una forma antigua si es ambigua: acaba con dos sustitutas distintas (Estándar 350 → 400 y
 * Premium 350 → 500) u otra versión mantiene ese valor (Estándar sigue en 350 y Premium 350 → 500).
 * Mejor no proponer nada que proponer mal.
 */
export function valueChanges(before: Product, after: Product): ValueChange[] {
  const all: ValueChange[] = [];
  const kept: string[] = [];
  const pairs = after.variants.flatMap((v) => {
    const old = before.variants.find((x) => x.id === v.id);
    return old ? [[old, v] as const] : [];
  });
  for (const [old, v] of pairs) {
    if (old.price.amount === v.price.amount) kept.push(...pricePairs(old.price, old.price).map((p) => p.from));
    else all.push({ label: `Precio ${v.name}: ${formatMoney(old.price)} → ${formatMoney(v.price)}`, pairs: pricePairs(old.price, v.price) });
  }
  for (const [old, v] of pairs) {
    const [b, a] = [effectiveSpecs(before, old), effectiveSpecs(after, v)];
    all.push(...specChanges(b, a));
    kept.push(...keptForms(b, a));
  }
  // Cada forma antigua → sus sustitutas; un valor que se mantiene cuenta como sustituta de sí mismo
  const targets = new Map<string, Set<string>>();
  const add = (from: string, to: string) => targets.set(from, (targets.get(from) ?? new Set()).add(to));
  for (const p of all.flatMap((c) => c.pairs)) add(p.from, p.to);
  for (const from of kept) add(from, from);
  // Varias versiones con el mismo cambio dan el mismo par: se queda el primero
  const seen = new Set<string>();
  return all
    .map((c) => ({ ...c, pairs: c.pairs.filter((p) => targets.get(p.from)!.size === 1 && (seen.has(p.from) ? false : (seen.add(p.from), true))) }))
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

const variantFeaturesOf = (p: Product): Record<string, string[]> =>
  Object.fromEntries(p.variants.flatMap((v) => (v.specsOverride?.features ? [[v.id, v.specsOverride.features]] : [])));

export function docOf(p: Product, features: string[] = p.specs.features, variantFeatures: Record<string, string[]> = variantFeaturesOf(p)): TextDoc {
  return { texts: textsOf(p), features: [...features], variantFeatures: Object.fromEntries(Object.entries(variantFeatures).map(([id, l]) => [id, [...l]])) };
}

function fields(doc: TextDoc, variantNames: Record<string, string>): { id: string; label: string; value: string }[] {
  const t = doc.texts;
  return [
    { id: 'subtitle', label: 'Subtítulo', value: t.subtitle },
    { id: 'claim', label: 'Eslogan', value: t.claim },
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
    ...Object.entries(doc.variantFeatures).flatMap(([id, list]) =>
      list.map((value, i) => ({ id: `variantFeatures.${id}.${i}`, label: `Característica ${i + 1} de ${variantNames[id] ?? id}`, value })),
    ),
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
    else if (head === 'variantFeatures') out.variantFeatures[key]![Number(sub)] = m.after;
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

/** PATCH de Especificaciones de una moto (lo que envía SpecsDialog) */
export interface SpecsBody {
  specs: Specs;
  variantSpecs: Record<string, SpecsOverride | null>;
}

/** Características propias de cada versión según los overrides que se van a enviar: null o sin features no cuenta */
export function overrideFeatures(variantSpecs: Record<string, SpecsOverride | null>): Record<string, string[]> {
  return Object.fromEntries(Object.entries(variantSpecs).flatMap(([id, o]) => (o?.features ? [[id, o.features]] : [])));
}

/** Documento a revisar al guardar especificaciones: los textos de la ficha y las características NUEVAS (ficha y versiones) */
export function specsReviewDoc(p: Product, body: SpecsBody): TextDoc {
  return docOf(p, body.specs.features, overrideFeatures(body.variantSpecs));
}

/**
 * El PATCH de Especificaciones con las menciones marcadas aplicadas: las características vuelven a `specs` y a cada
 * versión que ya traía las suyas en el override; `texts` solo si se marcó algún texto que no es una característica.
 */
export function reviewedSpecsBody(p: Product, body: SpecsBody, mentions: Mention[], selected: ReadonlySet<string>): SpecsBody & { texts?: ProductTexts } {
  const doc = applyMentions(specsReviewDoc(p, body), mentions, selected);
  const variantSpecs = Object.fromEntries(
    Object.entries(body.variantSpecs).map(([id, o]) => [id, o?.features && doc.variantFeatures[id] ? { ...o, features: doc.variantFeatures[id] } : o]),
  );
  const out: SpecsBody = { specs: { ...body.specs, features: doc.features }, variantSpecs };
  return picked(mentions, selected).some(isTextMention) ? { ...out, texts: doc.texts } : out;
}

/** Menciones marcadas */
const picked = (mentions: Mention[], selected: ReadonlySet<string>) => mentions.filter((m) => selected.has(m.id));
/** Una mención de los textos de la moto (no de sus características, que viven en specs) */
const isTextMention = (m: Mention) => !m.id.startsWith('features.') && !m.id.startsWith('variantFeatures.');
const variantNames = (p: Product) => Object.fromEntries(p.variants.map((v) => [v.id, v.name]));

/** PATCH de precios desde la tabla del panel */
export interface PriceBody {
  prices: Record<string, number>;
}

/** La ficha con unos precios nuevos (versión → céntimos) */
export function productWithPrices(p: Product, prices: Record<string, number>): Product {
  return { ...p, variants: p.variants.map((v) => (Object.hasOwn(prices, v.id) ? { ...v, price: { ...v.price, amount: prices[v.id]! } } : v)) };
}

/** Qué muestra "Revisa los textos" al guardar unos precios: el cambio en llano y las frases que dicen el precio antiguo */
export function priceReview(p: Product, body: PriceBody): { changes: string[]; mentions: Mention[] } {
  const changes = valueChanges(p, productWithPrices(p, body.prices));
  return { changes: changes.map((c) => c.label), mentions: findMentions(docOf(p), changes, variantNames(p)) };
}

/**
 * El PATCH de precios con las menciones marcadas aplicadas, todo en un commit: `texts` si se marcó algún texto,
 * `specs` (la ficha actual con sus características nuevas) si se marcó alguna de la ficha, y `variantSpecs` solo con
 * las versiones cuyas características se marcaron (su override actual con las características nuevas; el servidor
 * deja intactas las versiones que no vienen).
 */
export function reviewedPriceBody(
  p: Product,
  body: PriceBody,
  mentions: Mention[],
  selected: ReadonlySet<string>,
): PriceBody & { texts?: ProductTexts; specs?: Specs; variantSpecs?: Record<string, SpecsOverride> } {
  const chosen = picked(mentions, selected);
  const doc = applyMentions(docOf(p), mentions, selected);
  const ids = new Set(chosen.flatMap((m) => (m.id.startsWith('variantFeatures.') ? [m.id.split('.')[1]!] : [])));
  const variantSpecs = Object.fromEntries(
    p.variants.flatMap((v) => (ids.has(v.id) && v.specsOverride && doc.variantFeatures[v.id] ? [[v.id, { ...v.specsOverride, features: doc.variantFeatures[v.id]! }]] : [])),
  );
  return {
    ...body,
    ...(chosen.some(isTextMention) ? { texts: doc.texts } : {}),
    ...(chosen.some((m) => m.id.startsWith('features.')) ? { specs: { ...p.specs, features: doc.features } } : {}),
    ...(Object.keys(variantSpecs).length ? { variantSpecs } : {}),
  };
}

const DIGIT = /\p{N}/u;
const isHigh = (s: string, k: number) => k >= 0 && k < s.length && s.charCodeAt(k) >= 0xd800 && s.charCodeAt(k) <= 0xdbff;
const isLow = (s: string, k: number) => k >= 0 && k < s.length && s.charCodeAt(k) >= 0xdc00 && s.charCodeAt(k) <= 0xdfff;
/** Carácter de palabra o de número ("1,000" y "1.5" cuentan enteros); con un par surrogate mira el carácter entero */
const wordAt = (s: string, k: number) => {
  if (k < 0 || k >= s.length) return false;
  const start = isLow(s, k) && isHigh(s, k - 1) ? k - 1 : k;
  const ch = String.fromCodePoint(s.codePointAt(start)!);
  if (/[\p{L}\p{N}]/u.test(ch)) return true;
  return (ch === ',' || ch === '.') && DIGIT.test(s[k - 1] ?? '') && DIGIT.test(s[k + 1] ?? '');
};

/** Parte común y parte cambiada de dos textos (para resaltar el cambio); el corte no parte palabras ni números */
export function diffParts(before: string, after: string): { prefix: string; removed: string; added: string; suffix: string } {
  let i = 0;
  while (i < before.length && i < after.length && before[i] === after[i]) i++;
  if (isHigh(before, i - 1)) i--; // el corte caía entre las dos mitades de un emoji
  while (i > 0 && wordAt(before, i - 1) && (wordAt(before, i) || wordAt(after, i))) i--;
  let j = 0;
  while (j < before.length - i && j < after.length - i && before[before.length - 1 - j] === after[after.length - 1 - j]) j++;
  if (isLow(before, before.length - j)) j--;
  while (j > 0 && wordAt(before, before.length - j) && (wordAt(before, before.length - j - 1) || wordAt(after, after.length - j - 1))) j--;
  return { prefix: before.slice(0, i), removed: before.slice(i, before.length - j), added: after.slice(i, after.length - j), suffix: before.slice(before.length - j) };
}
