import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useId, useRef, useState } from 'preact/hooks';
import type { SettingsEntry } from '../../domain/admin';
import {
  MAX_MESSAGE,
  MESSAGE_KEYS,
  MESSAGE_LABEL,
  SOCIAL_LABEL,
  SOCIAL_NETWORKS,
  contactFormPatch,
  messageLength,
  messagePreview,
  phoneDisplay,
  type ContactField,
  type ContactSettings,
} from '../../domain/contactSettings';
import { AdminApiError } from '../../services/admin/AdminApiClient';
import { buildUrl } from '../../services/whatsapp/WhatsAppMessageBuilder';
import { safeHttpUrl, useAdmin } from './context';

/**
 * Pestaña "Redes y WhatsApp" (ADR-041), para admin y editor: enlaces de las redes, mensajes predefinidos de WhatsApp con
 * su vista previa y el número. El número solo lo cambia el administrador, escribiéndolo dos veces; el editor lo ve en
 * solo lectura. Valida con las reglas del servidor (contactFormPatch) y envía PATCH /settings solo con lo que cambia.
 */

type Phase = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; entry: SettingsEntry };

const NO_CHANGES = 'Sin cambios: las redes y los mensajes ya eran esos';
const STALE_SETTINGS = 'Alguien guardó las redes o los mensajes mientras editabas. Ya tienes aquí la versión actual: repite tus cambios.';

/**
 * Deja solo las cifras en el propio campo, no solo en el estado: si el filtrado deja el mismo valor (p. ej. "519" + "a"),
 * Preact no vuelve a pintar el input y la letra se quedaría a la vista. El cursor se queda donde estaba.
 */
const digitsOnly = (input: HTMLInputElement): string => {
  const raw = input.value;
  const digits = raw.replace(/\D/g, '');
  if (digits !== raw) {
    const caret = input.selectionStart ?? raw.length;
    const at = raw.slice(0, caret).replace(/\D/g, '').length;
    input.value = digits;
    input.setSelectionRange(at, at);
  }
  return digits;
};

const copy = (s: ContactSettings): ContactSettings => ({ social: { ...s.social }, messages: { ...s.messages }, whatsappNumber: s.whatsappNumber });

export default function ContactPanel() {
  const { api, announce, notify, handleError, user } = useAdmin();
  const isAdmin = user.role === 'admin';
  const uid = useId();
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [form, setForm] = useState<ContactSettings | null>(null);
  const [repeat, setRepeat] = useState('');
  /** Tras pulsar Guardar: solo entonces se avisa de que la repetición del número no coincide (no a cada cifra) */
  const [tried, setTried] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const errorsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (errors.length) errorsRef.current?.focus();
  }, [errors]);

  const fill = (entry: SettingsEntry) => {
    setPhase({ kind: 'ready', entry });
    setForm(copy(entry.data));
    setRepeat('');
    setTried(false);
  };

  /** quiet: recarga sin pasar por "Cargando…" (tras un 409, para que el aviso siga a la vista y con el foco) */
  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setPhase({ kind: 'loading' });
      try {
        fill(await api.settingsGet());
      } catch (e) {
        setPhase({ kind: 'error', message: handleError(e) });
      }
    },
    [api, handleError],
  );

  useEffect(() => {
    void load();
  }, [load]);

  if (phase.kind === 'loading' || (phase.kind === 'ready' && !form)) {
    return (
      <p class="muted" aria-busy="true" data-admin-contact-loading>
        Cargando las redes y los mensajes…
      </p>
    );
  }
  if (phase.kind === 'error' || !form) {
    return (
      <div class="adm-empty" role="alert">
        <p>No se pudieron cargar las redes y los mensajes: {phase.kind === 'error' ? phase.message : ''}</p>
        <button type="button" class="btn btn--secondary btn--sm" onClick={() => void load()}>
          Reintentar
        </button>
      </div>
    );
  }

  const { entry } = phase;
  const saved = entry.data;
  const result = contactFormPatch(saved, form, repeat, user.role);
  const fields: Partial<Record<ContactField, string>> = result.ok ? {} : result.fields;
  const fieldError = (k: ContactField) => (k === 'whatsappNumberRepeat' && !tried ? undefined : fields[k]);
  const numberChanged = isAdmin && form.whatsappNumber.trim() !== saved.whatsappNumber;
  const number = isAdmin ? form.whatsappNumber.trim() : saved.whatsappNumber;
  const testHref = fields.whatsappNumber ? undefined : buildUrl(number, messagePreview('general', fields['messages.general'] ? saved.messages.general : form.messages.general));

  const idOf = (k: string) => `${uid}-${k.replace(/\W/g, '-')}`;
  const describedBy = (...ids: (string | false | undefined)[]) => ids.filter(Boolean).join(' ') || undefined;
  // Bajo el campo el error va sin la etiqueta y con mayúscula inicial: "Quita «👋» porque…" (ADR-043)
  const errorText = (k: ContactField) => {
    const e = fieldError(k);
    return e ? (
      <span class="adm-error" id={`${idOf(k)}-e`} data-contact-error={k}>
        {e.charAt(0).toUpperCase() + e.slice(1)}
      </span>
    ) : null;
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    if (saving) return;
    setTried(true);
    if (!result.ok) return setErrors(result.errors);
    if (!Object.keys(result.patch).length) {
      setErrors([]);
      return notify(NO_CHANGES);
    }
    setSaving(true);
    setErrors([]);
    try {
      const r = await api.settingsPatch({ sha: entry.sha, ...result.patch });
      // Lo que devuelve el servidor (normalizado y con su sha) es el nuevo punto de partida
      fill({ data: r.data, sha: r.sha, path: r.path });
      if (r.commit) announce(r.commit, 'Guardado: redes y WhatsApp. Publicando los cambios…');
      else notify(NO_CHANGES);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 409) {
        // Otro guardado se adelantó: se carga lo actual (lo escrito aquí partía de la versión vieja). Un solo aviso, el
        // de la caja; "Guardar" sigue desactivado hasta tener la versión actual y su sha.
        setErrors([STALE_SETTINGS]);
        await load(true);
      } else {
        const msg = handleError(err);
        setErrors(err instanceof AdminApiError && err.details.length ? [err.message, ...err.details] : [msg]);
      }
    } finally {
      setSaving(false);
    }
  };

  const setSocial = (n: (typeof SOCIAL_NETWORKS)[number], v: string) => setForm((f) => f && { ...f, social: { ...f.social, [n]: v } });
  const setMessage = (k: (typeof MESSAGE_KEYS)[number], v: string) => setForm((f) => f && { ...f, messages: { ...f.messages, [k]: v } });

  const fieldset = (legend: string, hint: ComponentChildren, children: ComponentChildren) => (
    <fieldset class="adm-fieldset">
      <legend class="label">{legend}</legend>
      <p class="hint">{hint}</p>
      {children}
    </fieldset>
  );

  return (
    <form class="adm-form adm-contact" onSubmit={submit} noValidate data-admin-contact>
      <p class="hint">Lo que cambies aquí se ve en toda la web unos minutos después de guardar.</p>

      {fieldset(
        'Redes sociales',
        'Pega el enlace completo del perfil. Si dejas una vacía, esa red no aparece en la web.',
        SOCIAL_NETWORKS.map((n) => {
          const k: ContactField = `social.${n}`;
          const err = fieldError(k);
          const href = err ? undefined : safeHttpUrl(form.social[n].trim());
          return (
            <div class="adm-text-field" key={n}>
              <div class="adm-url-row">
                <label class="field" for={idOf(k)}>
                  <span class="label">{SOCIAL_LABEL[n]}</span>
                  <input
                    id={idOf(k)}
                    class="input"
                    type="url"
                    inputMode="url"
                    spellcheck={false}
                    autoComplete="off"
                    value={form.social[n]}
                    onInput={(e) => setSocial(n, (e.target as HTMLInputElement).value)}
                    aria-invalid={err ? true : undefined}
                    aria-describedby={describedBy(err && `${idOf(k)}-e`)}
                    data-contact={k}
                  />
                </label>
                {href && (
                  <a class="btn btn--ghost btn--sm" href={href} target="_blank" rel="noopener noreferrer" data-contact-open={n}>
                    Abrir<span class="visually-hidden"> {SOCIAL_LABEL[n]} (pestaña nueva)</span>
                  </a>
                )}
              </div>
              {errorText(k)}
            </div>
          );
        }),
      )}

      {fieldset(
        'Mensajes de WhatsApp',
        'El texto con el que se abre WhatsApp al pulsar cada botón; el cliente puede cambiarlo antes de enviarlo. Sin emojis: algunos clientes no los ven bien.',
        MESSAGE_KEYS.map((k) => {
          const key: ContactField = `messages.${k}`;
          const { label, where } = MESSAGE_LABEL[k];
          const err = fieldError(key);
          const length = messageLength(form.messages[k]);
          return (
            <div class="adm-text-field" key={k}>
              <label class="field" for={idOf(key)}>
                <span class="label">{label}</span>
              </label>
              <span class="hint" id={`${idOf(key)}-w`}>
                {where}
              </span>
              <textarea
                id={idOf(key)}
                class="textarea"
                rows={3}
                value={form.messages[k]}
                onInput={(e) => setMessage(k, (e.target as HTMLTextAreaElement).value)}
                aria-invalid={err ? true : undefined}
                aria-describedby={describedBy(`${idOf(key)}-w`, `${idOf(key)}-c`, err && `${idOf(key)}-e`)}
                data-contact={key}
              />
              {/* Contador sin aria-live, para no anunciar cada tecla */}
              <span id={`${idOf(key)}-c`} class={`hint adm-count adm-count--${length > MAX_MESSAGE ? 'larga' : 'buena'}`}>
                <strong>
                  {length}/{MAX_MESSAGE}
                </strong>{' '}
                caracteres
              </span>
              {errorText(key)}
              <div class="adm-wa-preview">
                <span class="adm-wa-preview__label">{k === 'inquiry' ? 'Así llega (con un modelo de ejemplo)' : 'Así llega'}</span>
                <p class="adm-wa-preview__text" data-contact-preview={k}>
                  {messagePreview(k, form.messages[k])}
                </p>
              </div>
            </div>
          );
        }),
      )}

      {fieldset(
        'Número de WhatsApp',
        isAdmin ? 'A este número llegan todos los pedidos y consultas de la web. Para cambiarlo tienes que escribirlo dos veces.' : 'A este número llegan los pedidos y consultas de la web. Solo el administrador puede cambiarlo.',
        <>
          {isAdmin ? (
            <>
              <div class="adm-text-field">
                <label class="field" for={idOf('whatsappNumber')}>
                  <span class="label">Número (51 y las 9 cifras del celular, sin espacios)</span>
                  <input
                    id={idOf('whatsappNumber')}
                    class="input"
                    inputMode="numeric"
                    autoComplete="off"
                    value={form.whatsappNumber}
                    onInput={(e) => {
                      const digits = digitsOnly(e.currentTarget);
                      setForm((f) => f && { ...f, whatsappNumber: digits });
                    }}
                    aria-invalid={fields.whatsappNumber ? true : undefined}
                    aria-describedby={describedBy(`${idOf('whatsappNumber')}-d`, fields.whatsappNumber && `${idOf('whatsappNumber')}-e`)}
                    data-contact="whatsappNumber"
                  />
                </label>
                <span class="hint" id={`${idOf('whatsappNumber')}-d`}>
                  En la web se ve como {phoneDisplay(fields.whatsappNumber ? saved.whatsappNumber : number)}
                  {numberChanged && !fields.whatsappNumber ? ` (ahora ${phoneDisplay(saved.whatsappNumber)})` : ''}.
                </span>
                {errorText('whatsappNumber')}
              </div>
              {numberChanged && (
                <div class="adm-text-field">
                  <label class="field" for={idOf('whatsappNumberRepeat')}>
                    <span class="label">Repite el número nuevo</span>
                    <input
                      id={idOf('whatsappNumberRepeat')}
                      class="input"
                      inputMode="numeric"
                      autoComplete="off"
                      value={repeat}
                      onInput={(e) => setRepeat(digitsOnly(e.currentTarget))}
                      aria-invalid={fieldError('whatsappNumberRepeat') ? true : undefined}
                      aria-describedby={describedBy(fieldError('whatsappNumberRepeat') && `${idOf('whatsappNumberRepeat')}-e`)}
                      data-contact="whatsappNumberRepeat"
                    />
                  </label>
                  {errorText('whatsappNumberRepeat')}
                </div>
              )}
            </>
          ) : (
            <label class="field" for={idOf('whatsappNumber')}>
              <span class="label">Número</span>
              <input id={idOf('whatsappNumber')} class="input" value={phoneDisplay(saved.whatsappNumber)} readOnly data-contact="whatsappNumber" />
            </label>
          )}
          {testHref && (
            <div>
              <a class="btn btn--secondary btn--sm" href={testHref} target="_blank" rel="noopener noreferrer" data-contact-test>
                Probar enlace<span class="visually-hidden"> de WhatsApp con este número (pestaña nueva)</span>
              </a>
            </div>
          )}
        </>,
      )}

      {errors.length > 0 && (
        <div class="adm-errors" role="alert" tabIndex={-1} ref={errorsRef} data-admin-contact-errors>
          <strong>No se ha guardado:</strong>
          <ul>
            {errors.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      <div class="adm-form__actions">
        <button type="submit" class="btn btn--primary" disabled={saving} data-admin-contact-save>
          {saving ? 'Guardando…' : 'Guardar redes y WhatsApp'}
        </button>
      </div>
    </form>
  );
}
