import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AdminCatalog, AdminKind, AdminUser, CatalogEntry, CommitInfo, DeleteResult, WriteResult } from '../../domain/admin';
import type { Part, Product } from '../../domain/types';
import { adminApi, AdminApiError, SESSION_EXPIRED_MESSAGE } from '../../services/admin/AdminApiClient';
import { AdminContext, CONFLICT_MESSAGE, GENERIC_ERROR, findEntry, isPromo, kindLabel, normalize, roleLabel, type AdminCtx, type AdminTab, type Tone } from './context';
import CatalogTable from './CatalogTable';
import DeployBanner from './DeployBanner';
import AccessPanel from './AccessPanel';
import SpecsDialog from './SpecsDialog';
import TextsDialog from './TextsDialog';
import ProductEditor from './ProductEditor';
import PartEditor from './PartEditor';
import DuplicateDialog from './DuplicateDialog';
import ConfirmDelete from './ConfirmDelete';
import BlogPanel from './BlogPanel';
import ContactPanel from './ContactPanel';
import LoginForm from './LoginForm';
import PasswordForm from './PasswordForm';
import Modal from './Modal';

/**
 * Raíz del panel /admin (ADR-018). Carga identidad y catálogo, mantiene el estado global
 * (catálogo con sha, mensajes aria-live, último commit para el banner) y abre los diálogos.
 * Sesión (ADR-024): sin cookie válida muestra el inicio de sesión; con contraseña temporal obliga a
 * cambiarla antes de cargar nada. Blog (ADR-026) y "Redes y WhatsApp" (ADR-041) son de los dos roles.
 * Toda petición pasa por AdminApiClient; las reglas de negocio viven en src/domain.
 */

type Phase =
  | { kind: 'loading' }
  | { kind: 'login'; notice?: string }
  | { kind: 'must-change'; user: AdminUser }
  | { kind: 'denied'; status: number; message: string }
  | { kind: 'error'; message: string; config?: boolean }
  | { kind: 'ready'; user: AdminUser; catalog: AdminCatalog };

type Dialog =
  | { type: 'edit'; kind: AdminKind; slug: string }
  | { type: 'create'; kind: AdminKind; draft: Product | Part }
  | { type: 'duplicate'; kind: AdminKind; promo?: boolean }
  | { type: 'delete'; kind: AdminKind; slug: string }
  | { type: 'specs'; kind: AdminKind; slug: string }
  | { type: 'texts'; slug: string }
  | { type: 'password' }
  | null;

const tabTitle: Record<AdminTab, string> = { products: kindLabel.products.plural, promociones: 'Promociones', repuestos: kindLabel.repuestos.plural, blog: 'Blog', contacto: 'Redes y WhatsApp' };

export default function AdminApp() {
  const api = adminApi;
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  /** Solo el administrador ve los motivos técnicos que acompañan a un aviso de error (ADR-043) */
  const technicalRef = useRef(false);
  technicalRef.current = phase.kind === 'ready' && phase.user.role === 'admin';
  const [tab, setTab] = useState<AdminTab>('products');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<{ text: string; tone: Tone; seq: number }>({ text: '', tone: 'info', seq: 0 });
  const [commit, setCommit] = useState<{ info: CommitInfo; seq: number } | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [reloadSeq, setReloadSeq] = useState(0);
  // Copia síncrona del catálogo: `latestSha` la lee sin esperar al re-render (escrituras encadenadas en una fila).
  // Toda mutación del catálogo pasa por aquí y después por setPhase, nunca al revés.
  const catalogRef = useRef<AdminCatalog | null>(null);

  const notify = useCallback((text: string, tone: Tone = 'info') => setStatus((s) => ({ text, tone, seq: s.seq + 1 })), []);

  /** Con el usuario ya identificado: catálogo → panel (o cambio de contraseña obligatorio). */
  const enter = useCallback(
    async (user: AdminUser) => {
      if (user.mustChangePassword) {
        setPhase({ kind: 'must-change', user });
        return;
      }
      setPhase({ kind: 'loading' });
      try {
        const catalog = await api.catalog();
        catalogRef.current = catalog;
        setPhase({ kind: 'ready', user, catalog });
      } catch (e) {
        if (e instanceof AdminApiError && e.status === 401) setPhase({ kind: 'login', notice: SESSION_EXPIRED_MESSAGE });
        else if (e instanceof AdminApiError && e.status === 403) setPhase({ kind: 'denied', status: 403, message: e.message });
        else if (e instanceof AdminApiError && e.code === 'config') setPhase({ kind: 'error', message: e.message, config: true });
        else setPhase({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    },
    [api],
  );

  const load = useCallback(async () => {
    setPhase({ kind: 'loading' });
    catalogRef.current = null;
    try {
      const user = await api.me();
      await enter(user);
    } catch (e) {
      // Un 401 "normal" es simplemente que no hay sesión; una redirección de un perímetro externo llega como sesión caducada
      if (e instanceof AdminApiError && e.status === 401) setPhase({ kind: 'login', notice: e.message === SESSION_EXPIRED_MESSAGE ? e.message : undefined });
      else if (e instanceof AdminApiError && e.status === 403) setPhase({ kind: 'denied', status: 403, message: e.message });
      else if (e instanceof AdminApiError && e.code === 'config') setPhase({ kind: 'error', message: e.message, config: true });
      else setPhase({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }, [api, enter]);

  useEffect(() => {
    void load();
  }, [load]);

  const logout = useCallback(async () => {
    setDialog(null);
    try {
      await api.logout();
    } catch {
      // la cookie caduca sola; la pantalla de login se muestra igualmente
    }
    catalogRef.current = null;
    api.setLocalUser(null);
    setPhase({ kind: 'login', notice: 'Has cerrado la sesión' });
  }, [api]);

  // Recarga en curso (p. ej. tras un 409): quien vaya a leer la ficha la espera para no partir de la versión vieja
  const reloading = useRef<Promise<void> | null>(null);
  const whenReloaded = useCallback(() => reloading.current ?? Promise.resolve(), []);

  const fetchCatalog = useCallback(async () => {
    try {
      const catalog = await api.catalog();
      catalogRef.current = catalog;
      setPhase((p) => (p.kind === 'ready' ? { ...p, catalog } : p));
      setReloadSeq((n) => n + 1);
    } catch (e) {
      if (e instanceof AdminApiError && e.status === 401) {
        setPhase({ kind: 'login', notice: SESSION_EXPIRED_MESSAGE });
        return;
      }
      notify(`No se pudo recargar el catálogo: ${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  }, [api, notify]);

  const reload = useCallback((): Promise<void> => {
    const p = fetchCatalog();
    reloading.current = p;
    void p.finally(() => {
      if (reloading.current === p) reloading.current = null;
    });
    return p;
  }, [fetchCatalog]);

  const latestEntry = useCallback((kind: AdminKind, slug: string) => (catalogRef.current ? findEntry(catalogRef.current, kind, slug) : undefined), []);
  const latestSha = useCallback((kind: AdminKind, slug: string): string | undefined => latestEntry(kind, slug)?.sha, [latestEntry]);

  const handleError = useCallback(
    (err: unknown): string => {
      if (err instanceof AdminApiError) {
        if (err.status === 401) {
          // Sesión caducada en mitad del trabajo: volver al inicio de sesión (lo escrito sin guardar se pierde)
          setDialog(null);
          setPhase({ kind: 'login', notice: SESSION_EXPIRED_MESSAGE });
          return SESSION_EXPIRED_MESSAGE;
        }
        if (err.status === 409) {
          notify(CONFLICT_MESSAGE, 'error');
          void reload();
          return CONFLICT_MESSAGE;
        }
        // El aviso del servidor ya viene en llano (ADR-042): se muestra tal cual (ADR-043). Los motivos de una
        // validación o de un conflicto son de la tienda; los demás (p. ej. un artículo guardado que no pasa el
        // esquema) solo los ve el administrador
        const showDetails = err.details.length > 0 && (err.code === 'validation' || err.code === 'conflict' || technicalRef.current);
        const text = showDetails ? `${err.message}: ${err.details.join('; ')}` : err.message;
        notify(text, 'error');
        return text;
      }
      // Un Error propio del panel ("La ficha ya no está en el catálogo…") es llano; uno del navegador o de un fallo
      // de programación (TypeError…) no: va a la consola y la tienda ve el aviso genérico
      const plain = err instanceof Error && err.constructor === Error && err.message;
      if (!plain) console.error('[admin]', err);
      const text = plain || GENERIC_ERROR;
      notify(text, 'error');
      return text;
    },
    [notify, reload],
  );

  const applyWrite = useCallback(
    (kind: AdminKind, result: WriteResult<Product | Part>) => {
      const current = catalogRef.current;
      if (current) {
        const entry = { data: result.data, sha: result.sha, path: result.path };
        const replace = <T extends Product | Part>(list: CatalogEntry<T>[]): CatalogEntry<T>[] => {
          const i = list.findIndex((e) => e.data.slug === result.data.slug);
          const typed = entry as CatalogEntry<T>;
          return i >= 0 ? list.map((e, j) => (j === i ? typed : e)) : [...list, typed];
        };
        const catalog: AdminCatalog = kind === 'products' ? { ...current, products: replace(current.products) } : { ...current, repuestos: replace(current.repuestos) };
        catalogRef.current = catalog;
        setPhase((p) => (p.kind === 'ready' ? { ...p, catalog } : p));
      }
      const commitInfo = result.commit;
      if (!commitInfo) {
        // PATCH sin cambios reales: el servidor no crea commit ni dispara build
        notify(`Sin cambios en ${result.data.name}: el valor ya era ese.`);
        return;
      }
      setCommit((c) => ({ info: commitInfo, seq: (c?.seq ?? 0) + 1 }));
      notify(`Guardado: ${result.data.name}. Publicando los cambios…`);
    },
    [notify],
  );

  const applyDelete = useCallback(
    (kind: AdminKind, slug: string, result: DeleteResult) => {
      const current = catalogRef.current;
      const name = (current && findEntry(current, kind, slug)?.data.name) || slug;
      if (current) {
        const catalog: AdminCatalog =
          kind === 'products'
            ? { ...current, products: current.products.filter((e) => e.data.slug !== slug) }
            : { ...current, repuestos: current.repuestos.filter((e) => e.data.slug !== slug) };
        catalogRef.current = catalog;
        setPhase((p) => (p.kind === 'ready' ? { ...p, catalog } : p));
      }
      setCommit((c) => ({ info: result.commit, seq: (c?.seq ?? 0) + 1 }));
      notify(`Borrado: ${name}. Publicando los cambios…`);
    },
    [notify],
  );

  const announce = useCallback(
    (info: CommitInfo, text: string) => {
      setCommit((c) => ({ info, seq: (c?.seq ?? 0) + 1 }));
      notify(text);
    },
    [notify],
  );

  const simulate = useCallback(
    (username: string | null) => {
      api.setLocalUser(username);
      setDialog(null);
      setTab('products');
      void load();
    },
    [api, load],
  );

  const ctx = useMemo<AdminCtx | null>(
    () => (phase.kind === 'ready' ? { user: phase.user, catalog: phase.catalog, api, notify, applyWrite, applyDelete, announce, handleError, reload, whenReloaded, reloadSeq, latestSha, latestEntry } : null),
    [phase, api, notify, applyWrite, applyDelete, announce, handleError, reload, whenReloaded, reloadSeq, latestSha, latestEntry],
  );

  const liveRegions = (
    <>
      <p class={`adm-status${status.tone === 'info' && status.text ? ' is-visible' : ''}`} role="status" aria-live="polite" data-admin-status>
        {status.tone === 'info' ? status.text : ''}
      </p>
      <p class={`adm-status adm-status--error${status.tone === 'error' && status.text ? ' is-visible' : ''}`} role="alert" data-admin-alert>
        {status.tone === 'error' ? status.text : ''}
      </p>
    </>
  );

  if (phase.kind === 'loading') {
    return (
      <div class="adm__panel" aria-busy="true">
        <p class="muted">Cargando el panel…</p>
      </div>
    );
  }

  if (phase.kind === 'login') {
    return <LoginForm notice={phase.notice} onLoggedIn={(user) => void enter(user)} />;
  }

  if (phase.kind === 'must-change') {
    return (
      <div class="adm__panel adm-login" data-admin-must-change>
        <div class="card adm-login__card">
          <h2>Elige tu contraseña</h2>
          <p class="muted">
            Conectado como <strong>{phase.user.username}</strong>
          </p>
          <PasswordForm user={phase.user} forced onChanged={(user) => void enter(user)} />
          <p class="hint">
            <button type="button" class="btn btn--ghost btn--sm" onClick={() => void logout()}>
              Cerrar sesión
            </button>
          </p>
        </div>
      </div>
    );
  }

  if (phase.kind === 'denied') {
    return (
      <div class="adm__panel card adm-denied" data-admin-denied>
        <h2>Sin acceso</h2>
        <p>Tu usuario no tiene acceso al panel. Pide al administrador de la tienda que te lo dé.</p>
        <div class="adm-who__actions">
          <button type="button" class="btn btn--secondary" onClick={() => void load()}>
            Reintentar
          </button>
          <button type="button" class="btn btn--ghost" onClick={() => void logout()}>
            Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  if (phase.kind === 'error' || !ctx) {
    return (
      <div class="adm__panel card adm-denied" role="alert" data-admin-error={phase.kind === 'error' && phase.config ? 'config' : 'error'}>
        {phase.kind === 'error' && phase.config ? (
          <>
            <h2>El panel no está disponible</h2>
            <p>Falta parte de la configuración del panel. Avisa al administrador.</p>
            {/* Plegado: quien lleva la tienda no necesita leerlo. El servidor no envía la variable que falta (ADR-042): va al log */}
            <details class="hint" data-admin-tech>
              <summary>Detalle técnico (para el administrador)</summary>
              <p>La variable que falta aparece en el registro de las funciones del proyecto en Cloudflare Pages.</p>
              <p>Revisa las variables del proyecto en Cloudflare Pages (docs/19-deployment.md §12).</p>
            </details>
          </>
        ) : (
          <>
            <h2>No se pudo cargar el panel</h2>
            <p>{phase.kind === 'error' ? phase.message : GENERIC_ERROR}</p>
          </>
        )}
        <button type="button" class="btn btn--secondary" onClick={() => void load()}>
          Reintentar
        </button>
      </div>
    );
  }

  const { user, catalog } = ctx;
  const isAdmin = user.role === 'admin';
  // El blog es de los dos roles (ADR-026; al editor solo se le bloquean las fotos), y "Redes y WhatsApp" también
  // (ADR-041; al editor solo se le bloquea el número)
  const tabs: AdminTab[] = ['products', 'promociones', 'repuestos', 'blog', 'contacto'];
  // Blog y "Redes y WhatsApp" no son colecciones del catálogo: sin contador ni buscador
  const isCollection = (k: AdminTab) => k !== 'blog' && k !== 'contacto';
  const catalogTab: AdminKind = tab === 'repuestos' ? 'repuestos' : 'products';
  // Productos y Promociones son la misma colección repartida por categoría (ADR-033)
  const entriesOf = (k: AdminTab): CatalogEntry<Product | Part>[] =>
    k === 'repuestos' ? catalog.repuestos : k === 'promociones' ? catalog.products.filter((e) => isPromo(e.data)) : k === 'products' ? catalog.products.filter((e) => !isPromo(e.data)) : [];
  const q = normalize(search.trim());
  const entries = entriesOf(tab);
  const filtered = q ? entries.filter((e) => normalize(e.data.name).includes(q) || normalize(e.data.slug).includes(q)) : entries;

  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const i = tabs.indexOf(tab);
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]!;
    selectTab(next);
    (document.getElementById(`adm-tab-${next}`) as HTMLButtonElement | null)?.focus();
  };
  // Al cambiar de colección se limpia el buscador (un filtro heredado dejaría la lista vacía sin explicación)
  const selectTab = (k: AdminTab) => {
    setTab(k);
    setSearch('');
  };

  const openCreate = (kind: AdminKind, draft: Product | Part) => setDialog({ type: 'create', kind, draft });

  return (
    <AdminContext.Provider value={ctx}>
      <div class="adm__panel" data-admin-app data-role={user.role}>
        <div class="adm-who">
          <span>
            Conectado como <strong>{user.username}</strong> · {roleLabel[user.role]}
          </span>
          <span class="adm-chips">
            {isAdmin && (
              <span class="badge" title="Rama de GitHub sobre la que se escribe">
                rama {user.branch}
              </span>
            )}
            {user.localMode && <span class="badge badge--new">Modo local</span>}
          </span>
          <span class="adm-who__actions">
            {!user.localMode && (
              <button type="button" class="btn btn--ghost btn--sm" onClick={() => setDialog({ type: 'password' })} data-admin-change-password>
                Cambiar contraseña
              </button>
            )}
            <button type="button" class="btn btn--secondary btn--sm" onClick={() => void logout()} data-admin-logout>
              Cerrar sesión
            </button>
          </span>
        </div>

        {liveRegions}
        <DeployBanner commit={commit} />

        <div class="adm-toolbar">
          <div class="tabs adm-tabs" role="tablist" aria-label="Colecciones" onKeyDown={onTabKey}>
            {tabs.map((k) => {
              const n = isCollection(k) ? entriesOf(k).length : null;
              return (
                <button
                  key={k}
                  type="button"
                  id={`adm-tab-${k}`}
                  class="tab"
                  role="tab"
                  aria-selected={tab === k}
                  aria-controls={`adm-panel-${k}`}
                  tabIndex={tab === k ? 0 : -1}
                  onClick={() => selectTab(k)}
                >
                  {tabTitle[k]}
                  {n !== null && <span class="adm-tab__count">{n}</span>}
                </button>
              );
            })}
          </div>
          {isCollection(tab) && (
            <div class="adm-toolbar__right">
              <input
                type="search"
                class="input adm-search"
                placeholder="Buscar por nombre"
                aria-label="Buscar por nombre"
                value={search}
                onInput={(e) => setSearch((e.target as HTMLInputElement).value)}
              />
              {isAdmin && (
                <button type="button" class="btn btn--primary" onClick={() => setDialog({ type: 'duplicate', kind: catalogTab, promo: tab === 'promociones' })} data-admin-new>
                  {tab === 'promociones' ? 'Nueva promoción' : catalogTab === 'products' ? 'Nuevo producto' : 'Nuevo repuesto'}
                </button>
              )}
            </div>
          )}
        </div>

        <section id={`adm-panel-${tab}`} role="tabpanel" aria-labelledby={`adm-tab-${tab}`} tabIndex={0} class="adm-tabpanel">
          {tab === 'blog' ? (
            <BlogPanel />
          ) : tab === 'contacto' ? (
            <ContactPanel />
          ) : (
            <CatalogTable
              kind={catalogTab}
              entries={filtered}
              total={entries.length}
              admin={isAdmin}
              onEdit={(slug) => setDialog({ type: 'edit', kind: catalogTab, slug })}
              onDelete={(slug) => setDialog({ type: 'delete', kind: catalogTab, slug })}
              onSpecs={(slug) => setDialog({ type: 'specs', kind: catalogTab, slug })}
              onTexts={(slug) => setDialog({ type: 'texts', slug })}
            />
          )}
        </section>

        {/* Accesos habla de variables y ramas: solo para el administrador. En modo local (desarrollo) sigue visible
            al simular el editor, porque ahí está el selector para volver. */}
        {(isAdmin || user.localMode) && <AccessPanel onSimulate={simulate} />}

        {/* Especificaciones: admin y editor (ADR-032) */}
        {dialog?.type === 'specs' && <SpecsDialog kind={dialog.kind} slug={dialog.slug} onClose={() => setDialog(null)} />}
        {/* Textos de la moto: admin y editor (ADR-040) */}
        {dialog?.type === 'texts' && <TextsDialog slug={dialog.slug} onClose={() => setDialog(null)} />}

        {dialog?.type === 'password' && (
          <Modal title="Cambiar contraseña" onClose={() => setDialog(null)}>
            <PasswordForm
              user={user}
              onCancel={() => setDialog(null)}
              onChanged={() => {
                setDialog(null);
                notify('Contraseña cambiada. Las demás sesiones abiertas con la contraseña anterior se han cerrado.');
              }}
            />
          </Modal>
        )}
        {dialog?.type === 'duplicate' && isAdmin && <DuplicateDialog kind={dialog.kind} promo={dialog.promo} onClose={() => setDialog(null)} onContinue={(draft) => openCreate(dialog.kind, draft)} />}
        {dialog?.type === 'edit' && isAdmin && (() => {
          const entry = findEntry(catalog, dialog.kind, dialog.slug);
          if (!entry) return null;
          return dialog.kind === 'products' ? (
            <ProductEditor entry={entry as CatalogEntry<Product>} onClose={() => setDialog(null)} />
          ) : (
            <PartEditor entry={entry as CatalogEntry<Part>} onClose={() => setDialog(null)} />
          );
        })()}
        {dialog?.type === 'create' && isAdmin && (dialog.kind === 'products' ? (
          <ProductEditor draft={dialog.draft as Product} onClose={() => setDialog(null)} />
        ) : (
          <PartEditor draft={dialog.draft as Part} onClose={() => setDialog(null)} />
        ))}
        {dialog?.type === 'delete' && isAdmin && (() => {
          const entry = findEntry(catalog, dialog.kind, dialog.slug);
          return entry ? <ConfirmDelete kind={dialog.kind} entry={{ slug: entry.data.slug, name: entry.data.name, sha: entry.sha, path: entry.path }} onClose={() => setDialog(null)} /> : null;
        })()}
      </div>
    </AdminContext.Provider>
  );
}
