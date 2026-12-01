import type { BlogEntry, BlogFrontmatter, BlogList, BlogSummary, BlogWriteResult, DeleteResult } from '../../../../src/domain/admin';
import { canPerform, commitMessage } from '../../../../src/domain/adminPolicy';
import { FrontmatterError, parseFrontmatter, serializeFrontmatter } from '../../../../src/domain/frontmatter';
import { blogSchema, parsePost } from '../../../../src/content/schemas';
import { plainBlogErrors } from '../../../../src/domain/blogRules';
import type { ContentStore, ListedFile } from './github';
import type { HandlerContext } from './handlers';
import { DIRS, plainDetails } from './handlers';
import { badRequest, badVersion, conflict, forbidden, isPlainObject, notFound, upstream, validation, type HttpError } from './http';

/**
 * Handlers del blog (ADR-023): artículos Markdown de src/content/blog/<slug>.md, solo para el rol admin.
 * Mismo patrón que handlers.ts (almacén inyectable, concurrencia por sha, validación con el esquema del
 * build antes de escribir). El tiempo de lectura no se escribe: lo calcula el build del cuerpo (ADR-016).
 */

export const BLOG_DIR = 'src/content/blog';

export const blogPath = (slug: string): string => `${BLOG_DIR}/${slug}.md`;

/** Orden fijo de claves en el frontmatter escrito (diffs mínimos; mismo orden que los ficheros actuales). */
const FRONTMATTER_KEYS: (keyof BlogFrontmatter)[] = ['title', 'description', 'category', 'publishedAt', 'updatedAt', 'author', 'image', 'relatedProducts', 'format', 'draft'];

export function serializePost(frontmatter: BlogFrontmatter, body: string): string {
  const ordered: Record<string, unknown> = {};
  for (const k of FRONTMATTER_KEYS) {
    const v = frontmatter[k];
    // draft solo se escribe cuando es true: un artículo publicado no lleva la clave (ADR-029)
    if (v === undefined || (k === 'draft' && v !== true)) continue;
    // La imagen también con orden fijo de claves (src, alt, width, height)
    ordered[k] = k === 'image' && frontmatter.image ? { src: frontmatter.image.src, alt: frontmatter.image.alt, width: frontmatter.image.width, height: frontmatter.image.height } : v;
  }
  return serializeFrontmatter(ordered, body);
}

const slugOf = (f: ListedFile): string => f.name.replace(/\.md$/, '');

function requireBlog(ctx: Pick<HandlerContext, 'user'>): void {
  if (!canPerform(ctx.user.role, 'blog')) throw forbidden('No tienes permiso para el blog');
}

const sameImage = (a: BlogFrontmatter['image'], b: BlogFrontmatter['image']): boolean =>
  a === b || (!!a && !!b && a.src === b.src && a.alt === b.alt && a.width === b.width && a.height === b.height);

/** 404 de un artículo que ya no está (otra persona lo borró): la ruta, al log (ADR-042). */
function postNotFound(slug: string): HttpError {
  console.error(`[admin] no existe ${blogPath(slug)} en el repositorio`);
  return notFound('No se ha encontrado este artículo: puede que lo hayan borrado. Recarga la página');
}

/**
 * Lee y valida un artículo del repositorio; un fichero que no pasa el esquema del build es un 502 (se corrige
 * por git). La tienda ve la dirección pública del artículo y el aviso en llano; la ruta y el motivo van al log.
 */
/** Artículo guardado que el panel no puede abrir (ADR-043): su dirección pública dice cuál es, en una sola frase */
const postBroken = (slug: string): string => `El artículo /blog/${slug} tiene un problema y el panel no puede abrirlo; avisa al administrador`;

async function readPost(store: ContentStore, slug: string): Promise<BlogEntry> {
  const path = blogPath(slug);
  const file = await store.read(path);
  if (!file) throw postNotFound(slug);
  let parsed: { data: Record<string, unknown>; body: string };
  try {
    parsed = parseFrontmatter(file.content);
  } catch (e) {
    console.error(`[admin] ${path} tiene un frontmatter que el panel no entiende (corrígelo por git):`, e instanceof FrontmatterError ? e.message : 'formato no admitido');
    throw upstream(postBroken(slug));
  }
  const r = parsePost(slug, parsed.data, parsed.body);
  if (!r.ok) {
    console.error(`[admin] ${path} no pasa la validación del build (corrígelo por git):`, r.errors.join('; '));
    throw upstream(postBroken(slug), r.errors);
  }
  return { slug, frontmatter: r.value.frontmatter, body: r.value.body, sha: file.sha, path };
}

async function listPostFiles(store: ContentStore): Promise<ListedFile[]> {
  return (await store.list(BLOG_DIR)).filter((f) => f.name.endsWith('.md'));
}

/* ---------- Lectura ---------- */

/** Lista de artículos (1 + N subpeticiones a GitHub: el frontmatter obliga a leer cada fichero). Más reciente primero. */
export async function listPosts(ctx: HandlerContext): Promise<BlogList> {
  requireBlog(ctx);
  const files = await listPostFiles(ctx.store);
  const entries = await Promise.all(files.map((f) => readPost(ctx.store, slugOf(f))));
  const posts: BlogSummary[] = entries.map((e) => ({
    slug: e.slug,
    title: e.frontmatter.title,
    category: e.frontmatter.category,
    publishedAt: e.frontmatter.publishedAt,
    ...(e.frontmatter.updatedAt ? { updatedAt: e.frontmatter.updatedAt } : {}),
    author: e.frontmatter.author,
    hasImage: Boolean(e.frontmatter.image),
    ...(e.frontmatter.draft === true ? { draft: true } : {}),
    sha: e.sha,
    path: e.path,
  }));
  posts.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug));
  return { posts, branch: ctx.user.branch };
}

export async function getPost(ctx: HandlerContext, slug: string): Promise<BlogEntry> {
  requireBlog(ctx);
  return readPost(ctx.store, slug);
}

/* ---------- Escritura ---------- */

function optionalReason(body: Record<string, unknown>): string | undefined {
  if (body.reason === undefined || body.reason === null) return undefined;
  if (typeof body.reason !== 'string') throw badRequest('reason debe ser texto');
  return body.reason;
}

/** 409 de un artículo (ADR-043): sin su dirección; el editor del panel lo cambia por su propio aviso */
const staleSha = (_slug: string) => conflict('Otra persona cambió este artículo mientras tanto: recarga la página e inténtalo de nuevo');

export async function putPost(ctx: HandlerContext, slug: string, body: unknown): Promise<BlogWriteResult> {
  requireBlog(ctx);
  if (!isPlainObject(body)) throw badRequest('El cuerpo debe ser un objeto');
  if (body.sha !== undefined && (typeof body.sha !== 'string' || !body.sha.trim())) throw badVersion('sha debe ser texto si se envía');
  const sha = body.sha as string | undefined;
  const reason = optionalReason(body);
  if (!isPlainObject(body.frontmatter)) throw badRequest('Falta frontmatter con los datos del artículo');
  if (typeof body.body !== 'string') throw badRequest('Falta body con el texto Markdown del artículo');

  const path = blogPath(slug);
  const [files, products] = await Promise.all([listPostFiles(ctx.store), ctx.store.list(DIRS.products)]);
  const existing = files.find((f) => f.path === path);
  const creating = sha === undefined;

  const parsed = parsePost(slug, body.frontmatter, body.body, { productSlugs: products.filter((f) => f.name.endsWith('.json')).map((f) => f.name.replace(/\.json$/, '')) });
  if (!parsed.ok) {
    // ADR-043: el editor ve los motivos de blogRules en llano, el HTML no aceptado en un solo aviso y, si falla el esquema, DATA_PLAIN
    const editor = (): string[] => {
      if (!blogSchema.strict().safeParse(body.frontmatter).success) return plainDetails(parsed.errors, () => []);
      return plainBlogErrors(parsed.errors, body.body as string);
    };
    throw validation('No se pudo guardar el artículo', ctx.user.role === 'admin' ? parsed.errors : editor());
  }

  if (creating && existing) throw conflict(`Ya existe un artículo con la dirección /blog/${slug}: elige otra`);
  if (!creating && !existing) throw postNotFound(slug);
  if (!creating && existing && existing.sha !== sha) throw staleSha(slug);

  // ADR-026: el editor escribe artículos pero no toca la foto (ni ponerla, ni cambiarla, ni quitarla)
  if (!canPerform(ctx.user.role, 'blogImage')) {
    const before = creating ? undefined : (await readPost(ctx.store, slug)).frontmatter.image;
    if (!sameImage(before, parsed.value.frontmatter.image)) throw forbidden('Las fotos del blog las pone el administrador: guarda el artículo sin cambiar la foto');
  }

  const content = serializePost(parsed.value.frontmatter, parsed.value.body);
  const message = commitMessage(creating ? 'crear' : 'actualizar', slug, ctx.user.username, { reason }, 'blog');
  const written = await ctx.store.write(path, content, message, sha);
  return { slug, frontmatter: parsed.value.frontmatter, body: parsed.value.body, sha: written.sha, path, commit: written.commit };
}

export async function deletePost(ctx: HandlerContext, slug: string, body: unknown): Promise<DeleteResult> {
  requireBlog(ctx);
  if (!isPlainObject(body)) throw badRequest('El cuerpo debe ser un objeto');
  if (typeof body.sha !== 'string' || !body.sha.trim()) throw badVersion('Falta el sha actual del fichero en el cuerpo');
  const reason = optionalReason(body);
  const path = blogPath(slug);
  const existing = (await listPostFiles(ctx.store)).find((f) => f.path === path);
  if (!existing) throw postNotFound(slug);
  if (existing.sha !== body.sha) throw staleSha(slug);
  // Nadie referencia a un artículo (es una hoja): no hay comprobación de referencias como en el catálogo.
  const { commit } = await ctx.store.remove(path, commitMessage('borrar', slug, ctx.user.username, { reason }, 'blog'), body.sha);
  return { path, commit };
}
