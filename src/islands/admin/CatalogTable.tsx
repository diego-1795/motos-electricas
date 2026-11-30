import { useEffect, useRef, useState } from 'preact/hooks';
import type { AdminKind, CatalogEntry, PartPatch, ProductPatch } from '../../domain/admin';
import { applyProductPatch } from '../../domain/adminPolicy';
import type { CategorySlug, Part, Product } from '../../domain/types';
import { availabilityLabel, productAvailability, sortedVariants, tierLabel } from '../../domain/product';
import { priceReview, reviewedPriceBody, type Mention, type PriceBody } from '../../domain/textAlign';
import { partKindSingular } from '../../lib/labels';
import { AdminApiError } from '../../services/admin/AdminApiClient';
import { kindLabel, STALE_REVIEW_MESSAGE, useAdmin } from './context';
import Modal from './Modal';
import TextReview from './TextReview';
import PriceCell from './PriceCell';
import StockCell from './StockCell';
import { effectiveAvailability, isLowStock, LOW_STOCK_LABEL } from '../../domain/stock';
import { site } from '../../config/site';
import HiddenToggle from './HiddenToggle';

interface Props {
  kind: AdminKind;
  entries: CatalogEntry<Product | Part>[];
  /** Total sin filtrar (para el mensaje "sin resultados") */
  total: number;
  admin: boolean;
  onEdit: (slug: string) => void;
  onDelete: (slug: string) => void;
  /** Especificaciones (admin y editor, ADR-032) */
  onSpecs: (slug: string) => void;
  /** Textos de la moto (admin y editor, ADR-040); solo productos */
  onTexts: (slug: string) => void;
}

const categoryLabel: Record<CategorySlug, string> = { bicimotos: 'Bicimotos', trimotos: 'Trimotos', repuestos: 'Repuestos', promociones: 'Promociones' };

/** Cuerpo de un PATCH de la tabla: el del dominio sin el sha, que se pone al llegar su turno en la cola */
type PatchBody = Omit<ProductPatch, 'sha'> | Omit<PartPatch, 'sha'>;

/** Cómo acabó un guardado de precio: guardado, o "Volver" desde "Revisa los textos" (el precio sigue escrito) */
type PriceOutcome = 'saved' | 'back';
const saved = (p: Promise<void>): Promise<PriceOutcome> => p.then(() => 'saved');

/** "Revisa los textos" de un precio (ADR-040): la ficha y el sha que se analizaron, y la celda que espera la decisión */
interface PriceReview {
  /** Identifica la revisión abierta: una que ya no es la abierta se cerró con el guardado en marcha */
  id: number;
  product: Product;
  sha: string;
  body: PriceBody;
  changes: string[];
  mentions: Mention[];
  selected: Set<string>;
  /** Libera la celda de precio (deja de estar "guardando") y el turno de la siguiente revisión */
  done: (outcome: PriceOutcome) => void;
  saving: boolean;
  errors: string[];
  /** Tras un 409 no se puede guardar desde aquí: la tabla ya se ha recargado */
  stale: boolean;
}

const PREMIUM_RULE = 'La versión Premium no puede ser más barata que la Estándar (cambia primero la otra versión)';

/**
 * Lista de productos o repuestos: nombre, categoría/tipo, precio(s) editables, disponibilidad,
 * estado (interruptor Oculto) y acciones de administrador. En móvil cada fila se apila como tarjeta.
 */
export default function CatalogTable({ kind, entries, total, admin, onEdit, onDelete, onSpecs, onTexts }: Props) {
  const { api, applyWrite, handleError, latestEntry, latestSha, whenReloaded } = useAdmin();
  // Escrituras sobre la misma ficha en serie: la segunda (p. ej. "Guardar" precio y acto seguido "Oculto")
  // espera a la primera y usa el sha que esta devolvió; sin esto el servidor respondería 409 a un cambio propio.
  const queues = useRef(new Map<string, Promise<void>>());
  const [review, setReview] = useState<PriceReview | null>(null);
  // Una revisión cada vez (ADR-040): cada apertura espera a que la anterior llame a done
  const reviewTurn = useRef<Promise<void>>(Promise.resolve());
  const reviewSeq = useRef(0);
  /** id de la revisión abierta; null si se cerró (también con su guardado en marcha) */
  const openReview = useRef<number | null>(null);
  const reviewErrors = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (review?.errors.length) reviewErrors.current?.focus();
  }, [review?.errors]);

  /** Un PATCH ya; `expectedSha`: el de la versión que se revisó ("Revisa los textos"); si no, el más reciente */
  const send = async (slug: string, body: PatchBody, expectedSha?: string): Promise<void> => {
    const sha = expectedSha ?? latestSha(kind, slug);
    if (!sha) throw new Error('La ficha ya no está en el catálogo; recarga la página');
    // Exactamente { sha, prices | price | hidden | stock | texts | specs | variantSpecs }: el servidor rechaza (422) cualquier otra clave
    const payload = { sha, ...body };
    const result =
      kind === 'products'
        ? await api.patch('products', slug, payload as Parameters<typeof api.patch<'products'>>[2])
        : await api.patch('repuestos', slug, payload as Parameters<typeof api.patch<'repuestos'>>[2]);
    applyWrite(kind, result);
  };

  /** Un PATCH en la cola de su fila: se envía cuando terminan los anteriores, con el sha más reciente */
  const patch = (slug: string, body: PatchBody): Promise<void> => {
    const key = `${kind}/${slug}`;
    const prev = queues.current.get(key) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(() => send(slug, body));
    queues.current.set(key, run);
    return run;
  };

  /**
   * Espera a que la cola de la fila deje de cambiar ("Oculto" o el stock pulsados mientras tanto también cuentan).
   * Devuelve esa cola envuelta: un async que devuelve una promesa la adopta en vez de devolverla.
   */
  const settle = async (key: string): Promise<{ q: Promise<void> | undefined }> => {
    let q: Promise<void> | undefined;
    do {
      q = queues.current.get(key);
      await q?.catch(() => undefined);
    } while (q !== queues.current.get(key));
    return { q };
  };

  /**
   * La ficha tal como ha quedado tras sus escrituras pendientes (y tras la recarga en curso, si un 409 la pidió), y qué
   * textos dicen el precio antiguo. `queue`: la cola sobre la que se analizó; si ya no es la de la fila, algo se coló.
   */
  const analyse = async (slug: string, body: PriceBody) => {
    const { q: queue } = await settle(`${kind}/${slug}`);
    await whenReloaded();
    const entry = latestEntry(kind, slug);
    if (!entry) throw new Error('La ficha ya no está en el catálogo; recarga la página');
    const product = entry.data as Product;
    return { queue, entry, product, ...priceReview(product, body) };
  };

  /**
   * Precio de una versión. Si algún texto de la moto dice el precio antiguo, antes "Revisa los textos" (ADR-040) y la
   * celda espera a la decisión: guardar (con o sin los textos marcados, en un solo PATCH) o volver (sin guardar).
   * Las revisiones se abren de una en una (la siguiente espera a que la anterior termine) y, mientras está abierta, la
   * revisión ocupa la cola de su fila: lo que se guarde después en esa fila va detrás y usa el sha que ella deja.
   */
  const savePrice = async (slug: string, variantId: string, cents: number): Promise<PriceOutcome> => {
    const key = `${kind}/${slug}`;
    const body: PriceBody = { prices: { [variantId]: cents } };
    if (!(await analyse(slug, body)).mentions.length) return saved(patch(slug, body));
    const prev = reviewTurn.current;
    let release!: () => void;
    const mine = new Promise<void>((r) => (release = r));
    reviewTurn.current = prev.then(() => mine);
    await prev;
    // La cola de la fila se libera al decidir (guardar o volver); no espera al turno, así que no hay interbloqueo
    let free = () => {};
    try {
      // Otra vez: la revisión anterior pudo cambiar esta misma ficha. Y hasta que nada se cuele en la cola entre
      // el análisis y la ocupación (esta comprobación y la ocupación van seguidas, sin await de por medio)
      let a = await analyse(slug, body);
      while (a.queue !== queues.current.get(key)) a = await analyse(slug, body);
      const { entry, product, changes, mentions } = a;
      if (!mentions.length) return await saved(patch(slug, body));
      queues.current.set(key, new Promise<void>((r) => (free = r)));
      const id = ++reviewSeq.current;
      openReview.current = id;
      return await new Promise<PriceOutcome>((done) =>
        setReview({ id, product, sha: entry.sha, body, changes, mentions, selected: new Set(mentions.map((m) => m.id)), done, saving: false, errors: [], stale: false }),
      );
    } finally {
      free();
      release();
    }
  };

  const finishReview = async (apply: boolean) => {
    if (!review || review.saving || review.stale) return;
    const r = review;
    const isOpen = () => openReview.current === r.id;
    setReview({ ...r, saving: true, errors: [] });
    try {
      // Directo, sin la cola: la revisión ya la ocupa. Con el sha de la versión revisada: si otro la cambió mientras
      // tanto, 409 y no se pisan sus textos
      await send(r.product.slug, apply ? reviewedPriceBody(r.product, r.body, r.mentions, r.selected) : r.body, r.sha);
      if (isOpen()) closeOpen();
      r.done('saved');
    } catch (err) {
      const msg = handleError(err);
      // Cerrado durante el guardado: el aviso ya está en la región de alertas y la celda conserva el precio escrito
      if (!isOpen()) return r.done('back');
      const stale = err instanceof AdminApiError && err.status === 409;
      const errors = stale ? [msg, STALE_REVIEW_MESSAGE] : err instanceof AdminApiError && err.details.length ? [err.message, ...err.details] : [msg];
      setReview((cur) => (cur?.id === r.id ? { ...cur, saving: false, errors, stale } : cur));
    }
  };

  const closeOpen = () => {
    openReview.current = null;
    setReview(null);
  };

  /** "Volver", Escape o ✕: el precio sigue escrito en la celda, sin guardar; el diálogo nativo devuelve el foco a "Guardar" */
  const closeReview = () => {
    if (!review) return;
    closeOpen();
    // Con el guardado en marcha, la celda se libera cuando este termine (finishReview)
    if (!review.saving) review.done('back');
  };

  const toggleReview = (id: string) =>
    setReview((r) => {
      if (!r) return r;
      const selected = new Set(r.selected);
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      return { ...r, selected };
    });

  if (entries.length === 0) {
    return (
      <p class="adm-empty muted" data-admin-empty>
        {total === 0 ? `No hay ${kindLabel[kind].plural.toLowerCase()} en el catálogo.` : 'Ningún resultado para esa búsqueda.'}
      </p>
    );
  }

  return (
    <>
      <div class="table-wrap adm-table-wrap">
        {/* Roles explícitos: en móvil las filas pasan a display:block y, sin ellos, Chrome/Safari pierden la semántica de tabla */}
        <table class="table adm-table" role="table" data-admin-table={kind}>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">Nombre</th>
              <th scope="col" role="columnheader">{kind === 'products' ? 'Categoría' : 'Tipo'}</th>
              <th scope="col" role="columnheader">{kind === 'products' ? 'Precios' : 'Precio'}</th>
              <th scope="col" role="columnheader">Stock</th>
              <th scope="col" role="columnheader">Disponibilidad</th>
              <th scope="col" role="columnheader">Estado</th>
              <th scope="col" role="columnheader">Acciones</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {entries.map((entry) => {
              const d = entry.data;
              const hidden = d.hidden === true;
              const isProduct = kind === 'products';
              const p = isProduct ? (d as Product) : null;
              const part = isProduct ? null : (d as Part);
              const variants = p ? sortedVariants(p) : [];
              return (
                <tr key={d.slug} role="row" class={hidden ? 'is-hidden' : undefined} data-admin-row={d.slug}>
                  <td role="cell" data-label="Nombre">
                    <div class="adm-name">
                      <strong>{d.name}</strong>
                      {hidden && <span class="badge adm-badge-hidden">Oculto</span>}
                    </div>
                    {admin && <code class="adm-slug">{d.slug}</code>}
                  </td>
                  <td role="cell" data-label={isProduct ? 'Categoría' : 'Tipo'}>{p ? categoryLabel[p.category] : partKindSingular[part!.kind]}</td>
                  <td role="cell" data-label={isProduct ? 'Precios' : 'Precio'} class="adm-td-prices">
                    {p &&
                      variants.map((v) => (
                        <PriceCell
                          key={v.id}
                          label={variants.length > 1 ? tierLabel[v.tier] : undefined}
                          name={`Precio ${tierLabel[v.tier]} de ${p.name}`}
                          amount={v.price.amount}
                          testId={`${p.slug}:${v.id}`}
                          validate={(cents) => {
                            // La misma política que impone el servidor (adminPolicy), sin duplicar la regla aquí
                            const r = applyProductPatch(p, { sha: entry.sha, prices: { [v.id]: cents } });
                            if (r.ok) return null;
                            return r.errors.some((m) => m.includes('Premium')) ? PREMIUM_RULE : r.errors.join('; ');
                          }}
                          onSave={(cents) => savePrice(p.slug, v.id, cents)}
                        />
                      ))}
                    {part && (
                      <PriceCell
                        name={`Precio de ${part.name}`}
                        amount={part.price.amount}
                        testId={part.slug}
                        onSave={(cents) => saved(patch(part.slug, { price: cents }))}
                      />
                    )}
                  </td>
                  <td role="cell" data-label="Stock" class="adm-td-prices">
                    {p &&
                      variants.map((v) => (
                        <StockCell
                          key={v.id}
                          label={variants.length > 1 ? tierLabel[v.tier] : undefined}
                          name={`Stock ${tierLabel[v.tier]} de ${p.name}`}
                          stock={v.stock}
                          testId={`${p.slug}:${v.id}`}
                          onSave={(n) => patch(p.slug, { stock: { [v.id]: n } })}
                        />
                      ))}
                    {part && <StockCell name={`Stock de ${part.name}`} stock={part.stock} testId={part.slug} onSave={(n) => patch(part.slug, { stock: n })} />}
                  </td>
                  <td role="cell" data-label="Disponibilidad" data-admin-availability={d.slug}>
                    {/* La disponibilidad que verá la web: con stock, manda el número (ADR-035) */}
                    {availabilityLabel[p ? productAvailability({ ...p, variants: p.variants.map((v) => ({ ...v, availability: effectiveAvailability(v.availability, v.stock) })) }) : effectiveAvailability(part!.availability, part!.stock)]}
                    {(p ? p.variants.some((v) => isLowStock(v.stock, site.stock.lowProducts)) : isLowStock(part!.stock, site.stock.lowParts)) && (
                      <span class="badge badge--low adm-badge-low">{LOW_STOCK_LABEL}</span>
                    )}
                  </td>
                  <td role="cell" data-label="Estado">
                    <HiddenToggle hidden={hidden} name={d.name} testId={d.slug} onChange={(next) => patch(d.slug, { hidden: next })} />
                  </td>
                  <td role="cell" data-label="Acciones" class="adm-td-actions">
                    <button type="button" class="btn btn--secondary btn--sm" onClick={() => onSpecs(d.slug)} aria-label={`Especificaciones de ${d.name}`} data-admin-specs-open={d.slug}>
                      Especificaciones
                    </button>
                    {isProduct && (
                      <button type="button" class="btn btn--secondary btn--sm" onClick={() => onTexts(d.slug)} aria-label={`Textos de ${d.name}`} data-admin-texts-open={d.slug}>
                        Textos
                      </button>
                    )}
                    {admin && (
                      <>
                        <button type="button" class="btn btn--secondary btn--sm" onClick={() => onEdit(d.slug)} aria-label={`Editar ficha de ${d.name}`}>
                          Editar ficha
                        </button>
                        <button type="button" class="btn btn--ghost btn--sm adm-btn-danger" onClick={() => onDelete(d.slug)} aria-label={`Borrar ${d.name}`}>
                          Borrar
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {review && (
        <Modal key={review.id} title={`Revisa los textos: ${review.product.name}`} onClose={closeReview} wide>
          {review.errors.length > 0 && (
            <div class="adm-errors" role="alert" tabIndex={-1} ref={reviewErrors} data-admin-review-errors>
              <strong>No se ha guardado:</strong>
              <ul>
                {review.errors.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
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
            stale={review.stale}
          />
        </Modal>
      )}
    </>
  );
}
