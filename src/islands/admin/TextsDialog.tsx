// src/islands/admin/TextsDialog.tsx
import { Fragment, type ComponentChildren } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { Product } from '../../domain/types';
import { DESCRIPTION_MAX, descriptionLength, type DescriptionLength } from '../../domain/blogRules';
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

/** Contador bajo un campo: orienta, no bloquea (como el del blog, ADR-037) */
type Counter = { status: DescriptionLength['status']; testId: string; children: ComponentChildren };
/** Opciones de un campo: obligatorio, ayuda y contador (ambos fuera del <label>, enlazados con aria-describedby) */
type FieldOpts = { required?: boolean; hint?: string; counter?: Counter };

/** Listas de bloques editables y el primer campo de cada bloque (al que va el foco) */
type ListKey = 'technology' | 'faqs';
const FIRST_FIELD: Record<ListKey, string> = { technology: 'title', faqs: 'question' };

function TextsEditor({ product, onClose }: { product: Product; onClose: () => void }) {
  const [form, setForm] = useState<TextsForm>(() => textsToForm(product));
  const { save, setErrors, errorBox, actions, saving } = useSave('products', product.slug, onClose, 'Sin cambios: los textos ya eran esos');
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  // Foco tras subir, bajar, quitar o añadir un bloque: los bloques se pintan por posición, así que el botón pulsado
  // se queda en la posición antigua; se enfoca el control que corresponde una vez pintado el cambio.
  const pendingFocus = useRef<string | null>(null);
  // El efecto corre con el DOM ya actualizado: se enfoca directamente (un rAF cancelado por otro render perdería el foco)
  useEffect(() => {
    const selector = pendingFocus.current;
    if (!selector) return;
    pendingFocus.current = null;
    formRef.current?.querySelector<HTMLElement>(selector)?.focus();
  });

  const set = <K extends keyof TextsForm>(k: K, v: TextsForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const names = Object.fromEntries(product.variants.map((v) => [v.id, v.name]));
  const seoTitleLength = form.seo.title.trim().length;
  const seoTitleStatus = !seoTitleLength ? 'vacia' : seoTitleLength > SEO_TITLE_IDEAL ? 'larga' : 'buena';
  const seoDesc = descriptionLength(form.seo.description);
  const idOf = (key: string) => `${uid}-${key.replace(/\W/g, '-')}`;

  const submit = (e: Event) => {
    e.preventDefault();
    const texts = textsFromForm(form);
    const errs = textsErrors(texts, names);
    if (errs.length) return setErrors(errs);
    void save({ texts });
  };

  /* ---------- Bloques: mover, quitar y añadir con el foco en su sitio ---------- */

  const actionSel = (k: ListKey, i: number, a: 'up' | 'down') => `[data-block-action="${k}.${i}.${a}"]`;
  const firstSel = (k: ListKey, i: number) => `[data-text="${k}.${i}.${FIRST_FIELD[k]}"]`;
  const addSel = (k: ListKey) => `[data-block-add="${k}"]`;
  const update = (k: ListKey, fn: <T>(list: T[]) => T[], focus: string) => {
    pendingFocus.current = focus;
    setForm((f) => (k === 'technology' ? { ...f, technology: fn(f.technology) } : { ...f, faqs: fn(f.faqs) }));
  };
  const moveBlock = (k: ListKey, i: number, d: -1 | 1) => {
    const len = form[k].length;
    const j = i + d;
    if (j < 0 || j >= len) return;
    // El mismo botón en la nueva posición; si allí queda deshabilitado (primero o último), la otra flecha
    const atEdge = d === -1 ? j === 0 : j === len - 1;
    const same = d === -1 ? 'up' : 'down';
    const other = d === -1 ? 'down' : 'up';
    update(k, (list) => move(list, i, d), actionSel(k, j, atEdge ? other : same));
  };
  const removeBlock = (k: ListKey, i: number) => {
    const len = form[k].length;
    // El bloque que ocupa ahora esa posición o, si no queda ninguno ahí, el botón de añadir
    update(k, (list) => list.filter((_, j) => j !== i), i < len - 1 ? firstSel(k, i) : addSel(k));
  };
  const addBlock = (k: ListKey) => {
    const len = form[k].length;
    pendingFocus.current = firstSel(k, len);
    setForm((f) => (k === 'technology' ? { ...f, technology: [...f.technology, { title: '', text: '' }] } : { ...f, faqs: [...f.faqs, { question: '', answer: '' }] }));
  };

  /* ---------- Campos ---------- */

  const describedBy = (key: string, o: FieldOpts) => [o.hint ? `${idOf(key)}-h` : '', o.counter ? `${idOf(key)}-c` : ''].filter(Boolean).join(' ') || undefined;
  const field = (label: string, key: string, control: ComponentChildren, o: FieldOpts) => (
    <div class="adm-text-field adm-form__full" key={key}>
      <label class="field">
        <span class="label">
          {label}
          {o.required && <span aria-hidden="true"> *</span>}
        </span>
        {control}
      </label>
      {o.hint && (
        <span class="hint" id={`${idOf(key)}-h`}>
          {o.hint}
        </span>
      )}
      {o.counter && (
        <span id={`${idOf(key)}-c`} class={`hint adm-count adm-count--${o.counter.status}`} data-text-count={o.counter.testId}>
          {o.counter.children}
        </span>
      )}
    </div>
  );
  const line = (label: string, key: string, value: string, onInput: (v: string) => void, max: number, o: FieldOpts = {}) =>
    field(label, key, <input class="input" value={value} maxLength={max} required={o.required} aria-describedby={describedBy(key, o)} onInput={(e) => onInput((e.target as HTMLInputElement).value)} data-text={key} />, o);
  const area = (label: string, key: string, value: string, onInput: (v: string) => void, max: number, o: FieldOpts = {}) =>
    field(label, key, <textarea class="textarea" value={value} maxLength={max} required={o.required} aria-describedby={describedBy(key, o)} onInput={(e) => onInput((e.target as HTMLTextAreaElement).value)} data-text={key} />, o);

  /** Subir, bajar y quitar un bloque; `noun` es como se nombra en los botones ("bloque 2", "pregunta 2") */
  const blockActions = (k: ListKey, i: number, noun: string) => (
    <div class="adm-blocks__actions">
      <button type="button" class="btn btn--ghost btn--sm" onClick={() => moveBlock(k, i, -1)} disabled={saving || i === 0} aria-label={`Subir ${noun}`} data-block-action={`${k}.${i}.up`}>
        ↑
      </button>
      <button type="button" class="btn btn--ghost btn--sm" onClick={() => moveBlock(k, i, 1)} disabled={saving || i === form[k].length - 1} aria-label={`Bajar ${noun}`} data-block-action={`${k}.${i}.down`}>
        ↓
      </button>
      <button type="button" class="btn btn--ghost btn--sm adm-btn-danger" onClick={() => removeBlock(k, i)} disabled={saving} aria-label={`Quitar ${noun}`} data-block-action={`${k}.${i}.remove`}>
        Quitar
      </button>
    </div>
  );
  const addButton = (k: ListKey, label: string, max: number) => (
    <div>
      <button type="button" class="btn btn--secondary btn--sm" onClick={() => addBlock(k)} disabled={saving || form[k].length >= max} data-block-add={k}>
        {label}
      </button>
    </div>
  );

  return (
    <Modal title={`Textos: ${product.name}`} onClose={onClose} wide>
      <form class="adm-form" onSubmit={submit} noValidate data-admin-texts ref={formRef}>
        <p class="hint">
          Lo que se lee en la página de la moto y en Google. Si cambias un precio o una especificación, el panel te propondrá corregir los textos que digan el valor antiguo. Los campos con * son obligatorios.
        </p>
        <fieldset class="adm-fieldset">
          <legend class="label">Presentación</legend>
          {line('Subtítulo', 'subtitle', form.subtitle, (v) => set('subtitle', v), TEXT_LIMITS.subtitle, { required: true })}
          {line('Eslogan', 'claim', form.claim, (v) => set('claim', v), TEXT_LIMITS.claim, { required: true })}
          {area('Descripción', 'description', form.description, (v) => set('description', v), TEXT_LIMITS.description, { required: true })}
          {product.variants.map((v) => (
            <Fragment key={v.id}>
              {line(`Descripción corta de ${v.name}`, `variantDescriptions.${v.id}`, form.variantDescriptions[v.id] ?? '', (x) => set('variantDescriptions', { ...form.variantDescriptions, [v.id]: x }), TEXT_LIMITS.variantDescription)}
            </Fragment>
          ))}
          {area('Puntos destacados', 'highlights', form.highlights, (v) => set('highlights', v), TEXT_LIMITS.highlights * (TEXT_LIMITS.highlight + 1), { hint: `Uno por línea, máximo ${TEXT_LIMITS.highlights}.` })}
        </fieldset>

        <fieldset class="adm-fieldset">
          <legend class="label">Tecnología</legend>
          <ol class="adm-blocks" role="list">
            {form.technology.map((t, i) => (
              <li key={i} class="adm-blocks__item" data-text-block={`technology.${i}`}>
                {/* Mismas etiquetas que los errores de textsErrors ("Título del bloque 2: es obligatorio") */}
                {line(`Título del bloque ${i + 1}`, `technology.${i}.title`, t.title, (v) => set('technology', form.technology.map((x, j) => (j === i ? { ...x, title: v } : x))), TEXT_LIMITS.techTitle)}
                {area(`Texto del bloque ${i + 1}`, `technology.${i}.text`, t.text, (v) => set('technology', form.technology.map((x, j) => (j === i ? { ...x, text: v } : x))), TEXT_LIMITS.techText)}
                {blockActions('technology', i, `bloque ${i + 1}`)}
              </li>
            ))}
          </ol>
          {addButton('technology', 'Añadir bloque', TEXT_LIMITS.technology)}
        </fieldset>

        <fieldset class="adm-fieldset">
          <legend class="label">Preguntas frecuentes de esta moto</legend>
          <ol class="adm-blocks" role="list">
            {form.faqs.map((f, i) => (
              <li key={i} class="adm-blocks__item" data-text-block={`faqs.${i}`}>
                {line(`Pregunta ${i + 1}`, `faqs.${i}.question`, f.question, (v) => set('faqs', form.faqs.map((x, j) => (j === i ? { ...x, question: v } : x))), TEXT_LIMITS.question)}
                {area(`Respuesta ${i + 1}`, `faqs.${i}.answer`, f.answer, (v) => set('faqs', form.faqs.map((x, j) => (j === i ? { ...x, answer: v } : x))), TEXT_LIMITS.answer)}
                {blockActions('faqs', i, `pregunta ${i + 1}`)}
              </li>
            ))}
          </ol>
          {addButton('faqs', 'Añadir pregunta', TEXT_LIMITS.faqs)}
        </fieldset>

        <fieldset class="adm-fieldset">
          <legend class="label">Google</legend>
          {/* Los contadores no son aria-live para no anunciar cada tecla */}
          {line('Título para Google', 'seo.title', form.seo.title, (v) => set('seo', { ...form.seo, title: v }), TEXT_LIMITS.seoTitle, {
            counter: {
              status: seoTitleStatus,
              testId: 'seo.title',
              children: (
                <>
                  <strong>
                    {seoTitleLength}/{SEO_TITLE_IDEAL}
                  </strong>{' '}
                  caracteres{seoTitleLength > SEO_TITLE_IDEAL ? ' · Google puede cortar el final' : ''}
                </>
              ),
            },
          })}
          {area('Descripción para Google', 'seo.description', form.seo.description, (v) => set('seo', { ...form.seo, description: v }), TEXT_LIMITS.seoDescription, {
            counter: {
              status: seoDesc.status,
              testId: 'seo.description',
              children: (
                <>
                  <strong>
                    {seoDesc.length}/{DESCRIPTION_MAX}
                  </strong>{' '}
                  caracteres · {seoDesc.message}
                </>
              ),
            },
          })}
        </fieldset>
        {errorBox}
        {actions('Guardar textos')}
      </form>
    </Modal>
  );
}
