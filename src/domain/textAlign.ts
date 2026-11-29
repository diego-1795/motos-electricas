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

const DIGIT = /\p{N}/u;
/** Carácter de palabra o de número ("1,000" y "1.5" cuentan enteros) */
const wordAt = (s: string, k: number) => {
  const ch = s[k];
  if (ch === undefined) return false;
  if (/[\p{L}\p{N}]/u.test(ch)) return true;
  return (ch === ',' || ch === '.') && DIGIT.test(s[k - 1] ?? '') && DIGIT.test(s[k + 1] ?? '');
};

/** Parte común y parte cambiada de dos textos (para resaltar el cambio); el corte no parte palabras ni números */
export function diffParts(before: string, after: string): { prefix: string; removed: string; added: string; suffix: string } {
  let i = 0;
  while (i < before.length && i < after.length && before[i] === after[i]) i++;
  while (i > 0 && wordAt(before, i - 1) && (wordAt(before, i) || wordAt(after, i))) i--;
  let j = 0;
  while (j < before.length - i && j < after.length - i && before[before.length - 1 - j] === after[after.length - 1 - j]) j++;
  while (j > 0 && wordAt(before, before.length - j) && (wordAt(before, before.length - j - 1) || wordAt(after, after.length - j - 1))) j--;
  return { prefix: before.slice(0, i), removed: before.slice(i, before.length - j), added: after.slice(i, after.length - j), suffix: before.slice(before.length - j) };
}
