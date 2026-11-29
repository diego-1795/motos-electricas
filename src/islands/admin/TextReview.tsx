// src/islands/admin/TextReview.tsx
import { useEffect, useRef } from 'preact/hooks';
import { diffParts, type Mention } from '../../domain/textAlign';

/**
 * Paso "Revisa los textos" (ADR-040): frases de la moto que todavía dicen el valor antiguo, con el cambio
 * resaltado y una casilla marcada por defecto. Al aparecer, el foco va a su párrafo de entrada.
 */
interface Props {
  changes: string[];
  mentions: Mention[];
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onSaveSelected: () => void;
  onSaveOnly: () => void;
  onBack: () => void;
  saving: boolean;
}

export default function TextReview({ changes, mentions, selected, onToggle, onSaveSelected, onSaveOnly, onBack, saving }: Props) {
  const intro = useRef<HTMLParagraphElement>(null);
  useEffect(() => intro.current?.focus(), []);
  return (
    <div class="adm-review" data-admin-review>
      <h3 class="adm-review__title">Revisa los textos</h3>
      <p tabIndex={-1} ref={intro} data-review-intro>
        Has cambiado <strong>{changes.join('; ')}</strong>. Estos textos de la moto todavía dicen el valor antiguo. Marca los que quieras actualizar a la vez:
      </p>
      <ul class="adm-review__list">
        {mentions.map((m) => {
          const d = diffParts(m.before, m.after);
          return (
            <li key={m.id} class="adm-review__item">
              <label class="adm-review__check">
                <input type="checkbox" checked={selected.has(m.id)} onChange={() => onToggle(m.id)} data-review-item={m.id} />
                <strong>{m.label}</strong>
              </label>
              <p class="adm-review__text">
                <span class="visually-hidden">{`Cambia «${d.removed}» por «${d.added}»: `}</span>
                {d.prefix}
                <del>{d.removed}</del>
                <ins>{d.added}</ins>
                {d.suffix}
              </p>
            </li>
          );
        })}
      </ul>
      <div class="adm-form__actions">
        <button type="button" class="btn btn--ghost" onClick={onBack} disabled={saving}>
          Volver
        </button>
        <button type="button" class="btn btn--secondary" onClick={onSaveOnly} disabled={saving} data-review-only>
          Guardar solo el dato
        </button>
        <button type="button" class="btn btn--primary" onClick={onSaveSelected} disabled={saving || selected.size === 0} data-review-apply>
          {saving ? 'Guardando…' : 'Guardar con los textos marcados'}
        </button>
      </div>
    </div>
  );
}
