import type { Part, PartSpec, Product, Specs } from './types';
import type { SpecsOverride } from './specsEdit';
import type { ProductTexts } from './textsEdit';

/**
 * Contrato del panel de administración (ADR-018) entre las Pages Functions
 * (functions/api/admin/*) y las islas Preact (src/islands/admin/*).
 * Solo tipos: sin lógica ni dependencias. La política de roles está en adminPolicy.ts.
 *
 * Rutas (mismo origen; sesión por cookie tras login con usuario y contraseña, ADR-024, ADR-025):
 *   POST   /api/admin/auth/login             LoginBody          → AdminUser (+ cookie de sesión)
 *   POST   /api/admin/auth/logout            —                  → { ok: true } (borra la cookie)
 *   POST   /api/admin/auth/password          ChangePasswordBody → AdminUser (nueva cookie; invalida las demás sesiones)
 *   POST   /api/admin/users/reset            ResetPasswordBody  → ResetPasswordResult (solo admin; otro usuario, ADR-025)
 *   GET    /api/admin/me                     → AdminUser
 *   GET    /api/admin/catalog                → AdminCatalog
 *   PATCH  /api/admin/products/:slug         ProductPatch  → WriteResult<Product>   (admin y editor)
 *   PATCH  /api/admin/repuestos/:slug        PartPatch     → WriteResult<Part>      (admin y editor)
 *   PUT    /api/admin/products/:slug         PutBody<Product> → WriteResult<Product> (solo admin; crea si no hay sha)
 *   PUT    /api/admin/repuestos/:slug        PutBody<Part>    → WriteResult<Part>    (solo admin)
 *   DELETE /api/admin/products/:slug         DeleteBody    → DeleteResult           (solo admin)
 *   DELETE /api/admin/repuestos/:slug        DeleteBody    → DeleteResult           (solo admin)
 *   GET    /api/admin/deploy                 → DeployStatus
 * Blog (ADR-023, solo admin):
 *   GET    /api/admin/blog                   → BlogList
 *   GET    /api/admin/blog/:slug             → BlogEntry
 *   PUT    /api/admin/blog/:slug             BlogPutBody   → BlogWriteResult (crea si no hay sha)
 *   DELETE /api/admin/blog/:slug             DeleteBody    → DeleteResult
 * Subidas (ADR-023, solo admin, solo PDF a public/docs):
 *   POST   /api/admin/uploads                UploadBody    → UploadResult
 * Redes sociales y WhatsApp (ADR-041, admin y editor; el número solo el admin → 403):
 *   GET    /api/admin/settings               → SettingsEntry
 *   PATCH  /api/admin/settings               SettingsPatch → SettingsWriteResult (commit null si no cambia nada)
 * Errores: AdminError con el código HTTP correspondiente (401, 403, 404, 409, 422, 502).
 */

import type { BlogFrontmatter } from './blogRules';
import type { ChangePasswordBody, LoginBody } from './adminAuth';
import type { ContactSettings, SettingsPatch } from './contactSettings';

export type { BlogFrontmatter, ChangePasswordBody, LoginBody, SettingsPatch };

/** Roles del panel (ADR-034): el permiso va con el rol, no con la persona; cada lista puede tener varios usuarios */
export type AdminRole = 'admin' | 'editor';

/** Colecciones gestionables desde el panel (carpetas de src/content) */
export type AdminKind = 'products' | 'repuestos';

export interface AdminUser {
  /** Usuario con el que entra (ADR-025) */
  username: string;
  role: AdminRole;
  /** Listas de ADMIN_USERS / EDITOR_USERS (solo lectura: se cambian en Cloudflare) */
  admins: string[];
  editors: string[];
  /** true cuando la identidad viene de ADMIN_LOCAL_USER (wrangler pages dev), nunca en producción */
  localMode: boolean;
  /** Rama de GitHub sobre la que se escribe (GITHUB_BRANCH, por defecto main) */
  branch: string;
  /**
   * true mientras el usuario siga con su contraseña temporal (ADR-024): el servidor solo admite
   * /me, /auth/password y /auth/logout hasta que la cambie. Ausente = false.
   */
  mustChangePassword?: boolean;
}

/** Fichero del repositorio: datos + sha del blob (control de concurrencia) */
export interface CatalogEntry<T> {
  data: T;
  sha: string;
  /** Ruta en el repo, p. ej. src/content/products/golden-eagle.json */
  path: string;
}

export interface AdminCatalog {
  products: CatalogEntry<Product>[];
  repuestos: CatalogEntry<Part>[];
  branch: string;
}

/** Lo ÚNICO que puede cambiar un editor en una ficha: precios por variante (céntimos), visibilidad, especificaciones (ADR-032), stock (ADR-035) y textos (ADR-040). */
export interface ProductPatch {
  /** sha actual del fichero; 409 si ya no coincide */
  sha: string;
  /** Motivo opcional, va al cuerpo del commit */
  reason?: string;
  hidden?: boolean;
  /** variantId → importe en céntimos de sol */
  prices?: Record<string, number>;
  /** Especificaciones completas de la ficha (ADR-032); el servidor valida la ficha resultante */
  specs?: Specs;
  /** variantId → lo que esa versión cambia respecto a la ficha; null = nada (ADR-032) */
  variantSpecs?: Record<string, SpecsOverride | null>;
  /** variantId → unidades en stock; null = sin control de stock (ADR-035) */
  stock?: Record<string, number | null>;
  /** Textos de la moto (ADR-040); el servidor valida la ficha resultante */
  texts?: ProductTexts;
}

export interface PartPatch {
  sha: string;
  reason?: string;
  hidden?: boolean;
  /** Importe en céntimos de sol */
  price?: number;
  /** Lista completa de especificaciones; [] las quita (ADR-032) */
  specs?: PartSpec[];
  /** Unidades en stock; null = sin control de stock (ADR-035) */
  stock?: number | null;
}

/** Ficha completa (solo admin). Sin sha = crear; con sha = sustituir. */
export interface PutBody<T> {
  sha?: string;
  reason?: string;
  data: T;
}

export interface DeleteBody {
  sha: string;
  reason?: string;
}

export interface CommitInfo {
  sha: string;
  url: string;
  message: string;
}

export interface WriteResult<T> {
  /** Nuevo sha del blob tras escribir */
  sha: string;
  path: string;
  data: T;
  /** null cuando un PATCH no cambia nada: no se crea commit ni se dispara build */
  commit: CommitInfo | null;
}

/** Redes, número y mensajes de WhatsApp (src/content/settings/contact.json, ADR-041) */
export interface SettingsEntry {
  data: ContactSettings;
  sha: string;
  path: string;
}

/** null en commit cuando el PATCH no cambia nada */
export interface SettingsWriteResult extends SettingsEntry {
  commit: CommitInfo | null;
}

export interface DeleteResult {
  path: string;
  commit: CommitInfo;
}

/**
 * 'config' = variables de entorno del panel incompletas (HTTP 500); 'upstream' = fallo de GitHub o de la API de Pages (502).
 * 'forbidden' también cubre el bloqueo temporal del login (HTTP 423) y la petición con `Origin` ajeno (403).
 */
export type AdminErrorCode = 'unauthorized' | 'forbidden' | 'not_found' | 'conflict' | 'validation' | 'bad_request' | 'upstream' | 'config';

export interface AdminError {
  code: AdminErrorCode;
  error: string;
  /** Lista de errores de validación (esquema + reglas), si aplica */
  details?: string[];
}

export type DeployState = 'queued' | 'building' | 'success' | 'failure' | 'unknown';

export interface DeployStatus {
  /** false si no hay credenciales de la API de Pages: el panel muestra "publicando… ~3 min" */
  available: boolean;
  state?: DeployState;
  createdAt?: string;
  url?: string;
  commitSha?: string;
}

/* ---------- Blog (ADR-023) ---------- */

/** Fila de la lista de artículos (sin cuerpo) */
export interface BlogSummary {
  slug: string;
  title: string;
  category: BlogFrontmatter['category'];
  publishedAt: string;
  updatedAt?: string;
  author: string;
  hasImage: boolean;
  /** Borrador (ADR-029): guardado pero no publicado */
  draft?: true;
  sha: string;
  /** src/content/blog/<slug>.md */
  path: string;
}

export interface BlogList {
  posts: BlogSummary[];
  branch: string;
}

/** Artículo completo: frontmatter ya validado + cuerpo Markdown + sha del fichero */
export interface BlogEntry {
  slug: string;
  frontmatter: BlogFrontmatter;
  body: string;
  sha: string;
  path: string;
}

/** Guardar un artículo (solo admin). Sin sha = crear; con sha = sustituir. */
export interface BlogPutBody {
  sha?: string;
  reason?: string;
  frontmatter: BlogFrontmatter;
  body: string;
}

export interface BlogWriteResult extends BlogEntry {
  commit: CommitInfo;
}

/* ---------- Subidas (ADR-023): solo PDF; las imágenes van por git ---------- */

/** PDF a escribir en el repo: ruta blanca (public/docs/<kebab>.pdf) + bytes en base64 */
export interface UploadBody {
  path: string;
  contentBase64: string;
  reason?: string;
}

export interface UploadResult {
  path: string;
  /** Referencia para el contenido: `/docs/x.pdf` */
  ref: string;
  bytes: number;
  sha: string;
  /** true si sustituyó un fichero que ya existía */
  replaced: boolean;
  commit: CommitInfo;
}

/* ---------- Usuarios (ADR-025) ---------- */

/** El admin restablece la contraseña de otro usuario del panel. */
export interface ResetPasswordBody {
  username: string;
}

/** Contraseña temporal en claro: se muestra UNA vez al admin; el usuario deberá cambiarla al entrar. */
export interface ResetPasswordResult {
  username: string;
  temporaryPassword: string;
}

/** Cabecera del modo local (solo wrangler pages dev; ver docs/19-deployment.md) */
export const LOCAL_USER_HEADER = 'x-admin-local-user';
