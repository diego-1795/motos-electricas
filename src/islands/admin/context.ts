import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { AdminCatalog, AdminKind, AdminUser, CatalogEntry, CommitInfo, DeleteResult, WriteResult } from '../../domain/admin';
import type { Part, Product } from '../../domain/types';
import { AdminApiError, type AdminApiClient } from '../../services/admin/AdminApiClient';

/** Estado compartido del panel (lo provee AdminApp; lo consumen las islas hijas). */

export type Tone = 'info' | 'error';

export interface AdminCtx {
  user: AdminUser;
  catalog: AdminCatalog;
  api: AdminApiClient;
  /** Mensaje para la región aria-live (info → role=status, error → role=alert) */
  notify(text: string, tone?: Tone): void;
  /** Tras una escritura correcta: sustituye/añade la entrada y dispara el banner de publicación */
  applyWrite(kind: AdminKind, result: WriteResult<Product | Part>): void;
  /** Tras un borrado correcto */
  applyDelete(kind: AdminKind, slug: string, result: DeleteResult): void;
  /** Tras una escritura fuera del catálogo (blog, subidas): anuncia el mensaje y dispara el banner de publicación */
  announce(commit: CommitInfo, text: string): void;
  /** Convierte cualquier error en texto legible; un 409 avisa del conflicto y recarga el catálogo. */
  handleError(err: unknown): string;
  /** errorLines con el rol de quien mira: para las cajas "No se ha guardado:" de los editores (ADR-043) */
  errorLines(err: unknown): string[];
  /** Vuelve a pedir el catálogo (conserva usuario y pestaña) */
  reload(): Promise<void>;
  /** Se resuelve cuando termina la recarga del catálogo en curso (al momento si no hay ninguna) */
  whenReloaded(): Promise<void>;
  /** Se incrementa en cada recarga del catálogo: las celdas descartan ediciones a medias */
  reloadSeq: number;
  /**
   * sha más reciente conocido de una ficha (se actualiza de forma síncrona con cada WriteResult y recarga,
   * sin esperar al re-render). Dos escrituras seguidas sobre la misma fila usan así el sha correcto.
   */
  latestSha(kind: AdminKind, slug: string): string | undefined;
  /** Entrada más reciente conocida de una ficha (datos y sha), con la misma copia síncrona que `latestSha` */
  latestEntry(kind: AdminKind, slug: string): CatalogEntry<Product | Part> | undefined;
}

export const AdminContext = createContext<AdminCtx | null>(null);

export function useAdmin(): AdminCtx {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin fuera de AdminApp');
  return ctx;
}

export const CONFLICT_MESSAGE = 'Otra persona cambió esta ficha mientras tanto. La tabla ya muestra la versión actual: repite tu cambio.';
/** Editor de ficha o de artículo tras un 409: su formulario parte de la versión antigua y no debe volver a guardarse */
export const STALE_EDITOR_MESSAGE = 'Cierra esta ventana, ábrela de nuevo y repite tus cambios.';
/** 409 al guardar un artículo (ADR-043): no es una ficha y no hace falta recargar el catálogo */
export const BLOG_CONFLICT_MESSAGE = 'Otra persona cambió este artículo mientras lo editabas.';
/** Aviso genérico cuando el error no trae un texto llano (ADR-043) */
export const GENERIC_ERROR = 'Algo salió mal. Vuelve a intentarlo.';
/** "Revisa los textos" de un precio tras un 409: la tabla ya se ha recargado con la versión actual */
export const STALE_REVIEW_MESSAGE = 'Pulsa «Volver»: la tabla ya muestra la versión actual de la ficha. Después repite el cambio de precio.';

/**
 * Texto de un error que no viene del API (ADR-043): un Error propio del panel ("La ficha ya no está en el catálogo…")
 * es llano y se muestra; uno del navegador o de un fallo de programación (TypeError…) va a la consola y la pantalla
 * dice GENERIC_ERROR.
 */
export function plainMessage(err: unknown): string {
  if (err instanceof AdminApiError) return err.message;
  const plain = err instanceof Error && err.constructor === Error && err.message;
  if (!plain) console.error('[admin]', err);
  return plain || GENERIC_ERROR;
}

/**
 * Líneas de un aviso de error (ADR-043), la misma regla en todo el panel: el aviso del servidor tal cual y, detrás,
 * sus motivos si son de una validación o de un conflicto (de la tienda) o si quien mira es el administrador
 * (`technical`). Lo usan handleError y las cajas "No se ha guardado:" de los editores.
 */
export function errorLines(err: unknown, technical: boolean): string[] {
  if (!(err instanceof AdminApiError)) return [plainMessage(err)];
  const showDetails = err.details.length > 0 && (err.code === 'validation' || err.code === 'conflict' || technical);
  return showDetails ? [err.message, ...err.details] : [err.message];
}

export const roleLabel: Record<AdminUser['role'], string> = { admin: 'Administrador', editor: 'Editor' };

export const kindLabel: Record<AdminKind, { singular: string; plural: string }> = {
  products: { singular: 'producto', plural: 'Productos' },
  repuestos: { singular: 'repuesto', plural: 'Repuestos' },
};

/**
 * Pestañas del panel: productos, promociones, repuestos, blog y "Redes y WhatsApp" (ADR-041). "Promociones" no es otra
 * colección: son los productos con categoría promociones, separados de los demás en su propia pestaña (ADR-033).
 */
export type AdminTab = 'products' | 'promociones' | 'repuestos' | 'blog' | 'contacto';

export const isPromo = (p: Product): boolean => p.category === 'promociones';

/** Fichero (PDF) → base64 (sin el prefijo data:) para UploadBody.contentBase64 */
export async function fileToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function findEntry(catalog: AdminCatalog, kind: AdminKind, slug: string): CatalogEntry<Product | Part> | undefined {
  const list: CatalogEntry<Product | Part>[] = kind === 'products' ? catalog.products : catalog.repuestos;
  return list.find((e) => e.data.slug === slug);
}

/** Céntimos → texto editable en soles ("1200", "1200.50") */
export function centsToInput(cents: number): string {
  const s = (cents / 100).toFixed(2);
  return s.endsWith('.00') ? s.slice(0, -3) : s;
}

/**
 * Solo enlaces http(s) absolutos: las URL que llegan del API (commit de GitHub, despliegue de Pages)
 * se pintan en `href`, y un esquema distinto (javascript:, data:…) no debe llegar nunca al DOM.
 */
export function safeHttpUrl(u: string | undefined | null): string | undefined {
  if (typeof u !== 'string' || !u) return undefined;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Búsqueda sin tildes ni mayúsculas */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}
