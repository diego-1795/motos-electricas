// src/islands/admin/TextsDialog.tsx
import { Fragment } from 'preact';
import { useId, useState } from 'preact/hooks';
import type { Product } from '../../domain/types';
import { DESCRIPTION_MAX, descriptionLength } from '../../domain/blogRules';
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

/** Opciones de un campo: obligatorio, ayuda bajo el campo e id de un contador que lo describe */
type FieldOpts = { required?: boolean; hint?: string; describedBy?: string };

function TextsEditor({ product, onClose }: { product: Product; onClose: () => void }) {
  const [form, setForm] = useState<TextsForm>(() => textsToForm(product));
  const { save, setErrors, errorBox, actions } = useSave('products', product.slug, onClose, 'Sin cambios: los textos ya eran esos');
  const uid = useId();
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

  const describedBy = (key: string, o: FieldOpts) => [o.hint ? `${idOf(key)}-h` : '', o.describedBy ?? ''].filter(Boolean).join(' ') || undefined;
  const labelOf = (label: string, required?: boolean) => (
    <span class="label">
      {label}
      {required && <span aria-hidden="true"> *</span>}
    </span>
  );
  const hintOf = (key: string, hint?: string) =>
    hint && (
      <span class="hint" id={`${idOf(key)}-h`}>
        {hint}
      </span>
    );

  const line = (label: string, key: string, value: string, onInput: (v: string) => void, max: number, o: FieldOpts = {}) => (
    <label class="field adm-form__full" key={key}>
      {labelOf(label, o.required)}
      <input class="input" value={value} maxLength={max} required={o.required} aria-describedby={describedBy(key, o)} onInput={(e) => onInput((e.target as HTMLInputElement).value)} data-text={key} />
      {hintOf(key, o.hint)}
    </label>
  );
  const area = (label: string, key: string, value: string, onInput: (v: string) => void, max: number, o: FieldOpts = {}) => (
    <label class="field adm-form__full" key={key}>
      {labelOf(label, o.required)}
      <textarea class="textarea" value={value} maxLength={max} required={o.required} aria-describedby={describedBy(key, o)} onInput={(e) => onInput((e.target as HTMLTextAreaElement).value)} data-text={key} />
      {hintOf(key, o.hint)}
    </label>
  );

  return (
    <Modal title={`Textos: ${product.name}`} onClose={onClose} wide>
      <form class="adm-form" onSubmit={submit} noValidate data-admin-texts>
        <p class="hint">
          Lo que se lee en la página de la moto y en Google. Si cambias un precio o una especificación, el panel te propondrá actualizar aquí lo que diga el valor antiguo. Los campos con * son obligatorios.
        </p>
        <fieldset class="adm-fieldset">
          <legend class="label">Presentación</legend>
          {line('Subtítulo', 'subtitle', form.subtitle, (v) => set('subtitle', v), TEXT_LIMITS.subtitle, { required: true })}
          {line('Claim', 'claim', form.claim, (v) => set('claim', v), TEXT_LIMITS.claim, { required: true })}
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
                {line(`Bloque ${i + 1}: título`, `technology.${i}.title`, t.title, (v) => set('technology', form.technology.map((x, j) => (j === i ? { ...x, title: v } : x))), TEXT_LIMITS.techTitle)}
                {area(`Bloque ${i + 1}: texto`, `technology.${i}.text`, t.text, (v) => set('technology', form.technology.map((x, j) => (j === i ? { ...x, text: v } : x))), TEXT_LIMITS.techText)}
                <div class="adm-blocks__actions">
                  <button type="button" class="btn btn--ghost btn--sm" onClick={() => set('technology', move(form.technology, i, -1))} disabled={i === 0} aria-label={`Subir bloque ${i + 1}`}>
                    ↑
                  </button>
                  <button type="button" class="btn btn--ghost btn--sm" onClick={() => set('technology', move(form.technology, i, 1))} disabled={i === form.technology.length - 1} aria-label={`Bajar bloque ${i + 1}`}>
                    ↓
                  </button>
                  <button type="button" class="btn btn--ghost btn--sm adm-btn-danger" onClick={() => set('technology', form.technology.filter((_, j) => j !== i))} aria-label={`Quitar bloque ${i + 1}`}>
                    Quitar
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <div>
            <button type="button" class="btn btn--secondary btn--sm" onClick={() => set('technology', [...form.technology, { title: '', text: '' }])} disabled={form.technology.length >= TEXT_LIMITS.technology}>
              Añadir bloque
            </button>
          </div>
        </fieldset>

        <fieldset class="adm-fieldset">
          <legend class="label">Preguntas frecuentes de esta moto</legend>
          <ol class="adm-blocks" role="list">
            {form.faqs.map((f, i) => (
              <li key={i} class="adm-blocks__item" data-text-block={`faqs.${i}`}>
                {line(`Pregunta ${i + 1}`, `faqs.${i}.question`, f.question, (v) => set('faqs', form.faqs.map((x, j) => (j === i ? { ...x, question: v } : x))), TEXT_LIMITS.question)}
                {area(`Respuesta ${i + 1}`, `faqs.${i}.answer`, f.answer, (v) => set('faqs', form.faqs.map((x, j) => (j === i ? { ...x, answer: v } : x))), TEXT_LIMITS.answer)}
                <div class="adm-blocks__actions">
                  <button type="button" class="btn btn--ghost btn--sm" onClick={() => set('faqs', move(form.faqs, i, -1))} disabled={i === 0} aria-label={`Subir pregunta ${i + 1}`}>
                    ↑
                  </button>
                  <button type="button" class="btn btn--ghost btn--sm" onClick={() => set('faqs', move(form.faqs, i, 1))} disabled={i === form.faqs.length - 1} aria-label={`Bajar pregunta ${i + 1}`}>
                    ↓
                  </button>
                  <button type="button" class="btn btn--ghost btn--sm adm-btn-danger" onClick={() => set('faqs', form.faqs.filter((_, j) => j !== i))} aria-label={`Quitar pregunta ${i + 1}`}>
                    Quitar
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <div>
            <button type="button" class="btn btn--secondary btn--sm" onClick={() => set('faqs', [...form.faqs, { question: '', answer: '' }])} disabled={form.faqs.length >= TEXT_LIMITS.faqs}>
              Añadir pregunta
            </button>
          </div>
        </fieldset>

        <fieldset class="adm-fieldset">
          <legend class="label">Google</legend>
          {/* Contadores (como el del blog, ADR-037): orientan, no bloquean. No son aria-live para no anunciar cada tecla. */}
          {line('Título para Google', 'seo.title', form.seo.title, (v) => set('seo', { ...form.seo, title: v }), TEXT_LIMITS.seoTitle, { describedBy: idOf('seo.title.count') })}
          <span id={idOf('seo.title.count')} class={`hint adm-count adm-count--${seoTitleStatus}`} data-text-count="seo.title">
            <strong>
              {seoTitleLength}/{SEO_TITLE_IDEAL}
            </strong>{' '}
            caracteres{seoTitleLength > SEO_TITLE_IDEAL ? ' · Google puede cortar el final' : ''}
          </span>
          {area('Descripción para Google', 'seo.description', form.seo.description, (v) => set('seo', { ...form.seo, description: v }), TEXT_LIMITS.seoDescription, { describedBy: idOf('seo.description.count') })}
          <span id={idOf('seo.description.count')} class={`hint adm-count adm-count--${seoDesc.status}`} data-text-count="seo.description">
            <strong>
              {seoDesc.length}/{DESCRIPTION_MAX}
            </strong>{' '}
            caracteres · {seoDesc.message}
          </span>
        </fieldset>
        {errorBox}
        {actions('Guardar textos')}
      </form>
    </Modal>
  );
}
