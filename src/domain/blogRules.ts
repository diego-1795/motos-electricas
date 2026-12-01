import type { BlogPost } from './types';
import { isValidSlug } from './catalogRules';
import { blogHtmlToText, validateBlogHtml } from './blogHtml';

/**
 * Reglas de integridad de un artículo del blog que el esquema (tipos) no expresa. Puras:
 * las ejecuta el servidor del panel antes de escribir (ADR-023) y reflejan lo que
 * scripts/validate-content.mjs comprueba en CI sobre src/content/blog/*.md.
 */

export type BlogFrontmatter = Omit<BlogPost, 'slug' | 'readingMinutes'>;

export interface BlogContext {
  /** Slugs de productos existentes (para `relatedProducts`) */
  productSlugs?: string[];
}

/** Imagen de portada: siempre un webp del repo en src/assets/blog (ADR-020, ADR-023). */
export const BLOG_IMAGE_RE = /^~\/assets\/blog\/[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/;

/** Referencias al mercado español que el blog no debe contener (validate:content). */
export const FOREIGN_MARKET_RE = /€|EUR|carnet|\bIVA\b/;

export const MAX_BODY_CHARS = 60_000;
/** El HTML del editor visual ocupa más que el mismo texto en Markdown (etiquetas, tablas) */
export const MAX_HTML_BODY_CHARS = 150_000;

/**
 * Astro renderiza el Markdown con HTML crudo permitido. La CSP frena <script>, javascript: e <iframe> ajenos,
 * pero no <meta http-equiv=refresh>, <style>, <form> o <base>: el cuerpo de un artículo solo admite Markdown.
 * (Se comprueba igual en el panel y en validate:content.)
 */
export const RAW_HTML_RE = /<\s*\/?\s*(script|iframe|object|embed|meta|style|link|base|form|input|button|svg|math|frame|frameset|template|slot|noscript)\b/i;

/** "¿Cómo elegir una bicimoto eléctrica?" → "como-elegir-una-bicimoto-electrica" (slug propuesto para un artículo nuevo). */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ñ/g, 'n')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
}

/** "precios" ocupado → "precios-2" (o -3…): el editor no elige la dirección, así que nunca choca (ADR-027). */
export function uniqueSlug(base: string, taken: readonly string[]): string {
  if (!base || !taken.includes(base)) return base;
  for (let n = 2; ; n += 1) {
    const suffix = `-${n}`;
    const candidate = `${base.slice(0, 80 - suffix.length).replace(/-+$/, '')}${suffix}`;
    if (!taken.includes(candidate)) return candidate;
  }
}

const isIsoDate = (s: string): boolean => /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/.test(s) && !Number.isNaN(Date.parse(s));

const REQUIRED = { title: 'El título es obligatorio', description: 'La descripción es obligatoria', author: 'El autor es obligatorio' } as const;

export function blogRules(slug: string, fm: BlogFrontmatter, body: string, ctx: BlogContext = {}): string[] {
  const errs: string[] = [];
  if (!isValidSlug(slug)) errs.push(`La dirección "${slug}" solo puede llevar minúsculas sin tildes, números y guiones (kebab-case)`);
  // Un borrador (ADR-029) puede quedar a medias: solo exige título; las reglas de seguridad y formato siguen
  const draft = fm.draft === true;
  for (const k of ['title', 'description', 'author'] as const) if (!fm[k].trim() && (k === 'title' || !draft)) errs.push(REQUIRED[k]);
  if (!isIsoDate(fm.publishedAt)) errs.push(`La fecha de publicación "${fm.publishedAt}" no es válida`);
  if (fm.updatedAt !== undefined && !isIsoDate(fm.updatedAt)) errs.push(`La fecha de actualización "${fm.updatedAt}" no es válida`);
  if (fm.image) {
    if (!BLOG_IMAGE_RE.test(fm.image.src)) errs.push(`La ruta de la foto debe ser ~/assets/blog/<nombre>.webp (es "${fm.image.src}")`);
    if (!fm.image.alt.trim()) errs.push('La foto necesita un texto alternativo (describe lo que se ve)');
  }
  const seen = new Set<string>();
  for (const r of fm.relatedProducts) {
    if (seen.has(r)) errs.push(`Modelo relacionado repetido: ${r}`);
    seen.add(r);
    if (ctx.productSlugs && !ctx.productSlugs.includes(r)) errs.push(`El modelo relacionado ${r} ya no está en el catálogo`);
  }
  // Editor visual (ADR-031): el cuerpo es HTML de una lista blanca estricta; si no, Markdown como siempre
  const html = fm.format === 'html';
  const plain = html ? blogHtmlToText(body) : body;
  if (!plain.trim() && !draft) errs.push('El texto del artículo está vacío');
  const max = html ? MAX_HTML_BODY_CHARS : MAX_BODY_CHARS;
  if (body.length > max) errs.push(`El texto supera los ${max} caracteres`);
  if (html) errs.push(...validateBlogHtml(body));
  else {
    if (RAW_HTML_RE.test(body)) errs.push('El texto no puede llevar código HTML (<script>, <iframe>, <style>…): usa solo el formato indicado (## títulos, **negrita**, listas, enlaces)');
    if (/\]\(\s*(javascript|data|vbscript):/i.test(body)) errs.push('Los enlaces solo pueden ir a una web (https://…), a una página de la tienda (/repuestos…) o a un email (mailto:)');
  }
  const text = `${fm.title}\n${fm.description}\n${plain}`;
  if (FOREIGN_MARKET_RE.test(text)) errs.push('Habla de España o del euro (€, EUR, carnet, IVA): para Perú usa S/, IGV y licencia');
  return errs;
}

/** Un solo aviso para el editor cuando el HTML del texto no pasa la lista blanca (ADR-043) */
export const BLOG_HTML_PLAIN = 'Parte del texto tiene un formato que la web no acepta (quizá algo pegado de otra página). Bórralo y vuelve a pegarlo sin formato.';

/**
 * Para quien no es administrador (ADR-043): los motivos de validateBlogHtml ("Atributo no permitido en <a>…") se
 * cambian por BLOG_HTML_PLAIN, una sola vez y en el sitio del primero; el resto de errores sigue igual.
 */
export function plainBlogErrors(errors: string[], body: string): string[] {
  const html = new Set(validateBlogHtml(body));
  if (!html.size) return errors;
  const out: string[] = [];
  for (const e of errors) {
    if (!html.has(e)) out.push(e);
    else if (!out.includes(BLOG_HTML_PLAIN)) out.push(BLOG_HTML_PLAIN);
  }
  return out;
}

/** Longitud recomendada de la descripción: Google muestra unos 155-160 caracteres en sus resultados (ADR-037) */
export const DESCRIPTION_MIN = 120;
export const DESCRIPTION_MAX = 160;

export interface DescriptionLength {
  length: number;
  status: 'vacia' | 'corta' | 'buena' | 'larga';
  message: string;
}

/** Aviso para el contador de la descripción. Solo orienta: no impide guardar. */
export function descriptionLength(text: string): DescriptionLength {
  const length = text.trim().length;
  if (!length) return { length, status: 'vacia', message: `Lo ideal: entre ${DESCRIPTION_MIN} y ${DESCRIPTION_MAX} caracteres` };
  if (length < DESCRIPTION_MIN) return { length, status: 'corta', message: `Un poco corta: lo ideal son ${DESCRIPTION_MIN}-${DESCRIPTION_MAX} caracteres` };
  if (length <= DESCRIPTION_MAX) return { length, status: 'buena', message: 'Buena longitud para Google' };
  return { length, status: 'larga', message: `Google cortará el final: pasa de ${DESCRIPTION_MAX} caracteres` };
}

