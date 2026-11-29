import type { Availability, Product, ProductColor, ProductVariant, Specs, VariantTier } from './types';
import { add, pen } from './money';
import type { Money } from './types';

export function defaultVariant(p: Product): ProductVariant {
  return p.variants.find((v) => v.isDefault) ?? p.variants[0]!;
}

/** Orden de presentación de las versiones: Estándar a la izquierda, Premium a la derecha (Diego, 2026-10-24). */
export const TIER_ORDER: VariantTier[] = ['estandar', 'premium'];

/** Variantes en orden de presentación fijo por tier (estable para el resto), sea cual sea el orden del JSON. */
export function sortedVariants(p: Pick<Product, 'variants'>): ProductVariant[] {
  return [...p.variants].sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier));
}

/** Precio "desde": variante más barata */
export function fromPrice(p: Product): Money {
  return p.variants.reduce((min, v) => (v.price.amount < min.amount ? v.price : min), p.variants[0]!.price);
}

export function variantPrice(variant: ProductVariant, color?: ProductColor): Money {
  return color?.priceDelta ? add(variant.price, color.priceDelta) : variant.price;
}

/** Specs efectivas de una variante (base + override) */
export function effectiveSpecs(p: Product, variant?: ProductVariant): Specs {
  const v = variant ?? defaultVariant(p);
  return { ...p.specs, ...(v.specsOverride ?? {}) };
}

export function maxRange(p: Product): number {
  return Math.max(...p.variants.map((v) => effectiveSpecs(p, v).rangeKm));
}

/**
 * Cifras de la gama para los textos del sitio (cabecera, portada, buscador): salen del catálogo, no se escriben
 * a mano. Autonomías por carga de las bicimotos (mínima y máxima entre todas sus versiones), su velocidad
 * máxima y la autonomía máxima de las trimotos. null si no hay bicimotos.
 */
export interface FleetFacts {
  bikeRangeMinKm: number;
  bikeRangeMaxKm: number;
  bikeTopSpeedKmh: number;
  /** null si el catálogo no tiene trimotos */
  trikeRangeMaxKm: number | null;
}

export function fleetFacts(products: Pick<Product, 'category' | 'specs' | 'variants'>[]): FleetFacts | null {
  const specsOf = (category: Product['category']): Specs[] =>
    products.filter((p) => p.category === category).flatMap((p) => p.variants.map((v) => ({ ...p.specs, ...(v.specsOverride ?? {}) })));
  const bikes = specsOf('bicimotos');
  if (!bikes.length) return null;
  const trikes = specsOf('trimotos');
  return {
    bikeRangeMinKm: Math.min(...bikes.map((s) => s.rangeMinKm ?? s.rangeKm)),
    bikeRangeMaxKm: Math.max(...bikes.map((s) => s.rangeKm)),
    bikeTopSpeedKmh: Math.max(...bikes.map((s) => s.topSpeedKmh)),
    trikeRangeMaxKm: trikes.length ? Math.max(...trikes.map((s) => s.rangeKm)) : null,
  };
}

export function productAvailability(p: Product): Availability {
  const order: Availability[] = ['en-stock', 'bajo-pedido', 'proximamente', 'agotado'];
  return p.variants
    .map((v) => v.availability)
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))[0] ?? 'agotado';
}

export const availabilityLabel: Record<Availability, string> = {
  'en-stock': 'En stock',
  'bajo-pedido': 'Bajo pedido',
  proximamente: 'Próximamente',
  agotado: 'Agotado',
};

export const licenseLabel = {
  'sin-licencia': 'Sin licencia',
  'B-I': 'Licencia B-I',
  'B-IIa': 'Licencia B-IIa',
  'B-IIb': 'Licencia B-IIb',
  'B-IIc': 'Licencia B-IIc',
} as const;

export const tierLabel: Record<VariantTier, string> = { estandar: 'Estándar', premium: 'Premium' };

/**
 * Garantía para la ficha y el comparador: "6 meses (motor y batería)" cuando
 * motor y batería comparten plazo; si difieren, "12 meses (batería: 6 meses)".
 */
export function warrantyLabel(s: Specs): string {
  return s.warrantyMonths === s.batteryWarrantyMonths
    ? `${s.warrantyMonths} meses (motor y batería)`
    : `${s.warrantyMonths} meses (batería: ${s.batteryWarrantyMonths} meses)`;
}

/** "30-35 km" si hay rango, "120 km" si no */
export function rangeLabel(s: Specs): string {
  return s.rangeMinKm && s.rangeMinKm !== s.rangeKm ? `${s.rangeMinKm}-${s.rangeKm} km` : `${s.rangeKm} km`;
}

/** Potencia siempre en W con separador es-PE ("800 W", "1,000 W"), igual que los textos del catálogo (ADR-038) */
export function powerLabel(powerW: number): string {
  return `${powerW.toLocaleString('es-PE')} W`;
}

export function kw(powerW: number): string {
  return `${(powerW / 1000).toLocaleString('es-PE', { maximumFractionDigits: 1 })} kW`;
}

export function batteryLabel(s: Specs): string {
  return `${s.battery.voltage}V ${s.battery.capacityAh}Ah`;
}

export function chargeLabel(s: Specs): string {
  const [a, b] = s.battery.chargeHours;
  return a === b ? `${a} h` : `${a}-${b} h`;
}

export const zeroMoney = pen(0);
