import type {
  AdminCatalog,
  AdminError,
  AdminErrorCode,
  AdminKind,
  AdminUser,
  BlogEntry,
  BlogList,
  BlogPutBody,
  BlogWriteResult,
  ChangePasswordBody,
  DeleteBody,
  LoginBody,
  DeleteResult,
  DeployStatus,
  PartPatch,
  ProductPatch,
  PutBody,
  ResetPasswordBody,
  ResetPasswordResult,
  SettingsEntry,
  SettingsPatch,
  SettingsWriteResult,
  UploadBody,
  UploadResult,
  WriteResult,
} from '../../domain/admin';
import { LOCAL_USER_HEADER } from '../../domain/admin';
import type { Part, Product } from '../../domain/types';

/**
 * Cliente HTTP del panel de administración (ADR-018, ADR-024): único punto de `fetch` hacia
 * `/api/admin/*` (mismo origen; la sesión viaja en una cookie HttpOnly que crea /auth/login).
 * Sin lógica de negocio: serializa, deserializa y convierte los errores JSON del servidor en AdminApiError.
 */

export class AdminApiError extends Error {
  readonly status: number;
  readonly code: AdminErrorCode;
  readonly details: string[];

  constructor(status: number, code: AdminErrorCode, message: string, details: string[] = []) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type Fetcher = typeof fetch;

/** Tipo de dato de cada colección del panel */
export type KindData<K extends AdminKind> = K extends 'products' ? Product : Part;
export type KindPatch<K extends AdminKind> = K extends 'products' ? ProductPatch : PartPatch;

const CODE_BY_STATUS: Record<number, AdminErrorCode> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  422: 'validation',
  // 500 sin `code` en el cuerpo: fallo del servidor, no de configuración (solo es `config` si el cuerpo lo dice; ADR-043)
  500: 'upstream',
  502: 'upstream',
};

/** Solo se acepta un `code` del contrato; cualquier otro valor del cuerpo se ignora y se deduce del estado HTTP */
const KNOWN_CODES: ReadonlySet<string> = new Set<AdminErrorCode>(['unauthorized', 'forbidden', 'not_found', 'conflict', 'validation', 'bad_request', 'upstream', 'config']);

export const SESSION_EXPIRED_MESSAGE = 'La sesión ha caducado: vuelve a iniciar sesión con tu usuario y contraseña';
/** Sin conexión con el API (ADR-043): en llano, sin el mensaje del navegador ("Failed to fetch"), que va a la consola */
export const NO_CONNECTION_MESSAGE = 'No hay conexión. Revisa tu internet y vuelve a intentarlo.';
/** Error del servidor sin aviso propio o respuesta que no es JSON (ADR-043) */
export const NO_RESPONSE_MESSAGE = 'El panel no respondió. Inténtalo en unos minutos y, si sigue, avisa al administrador';

export class AdminApiClient {
  private localUser: string | null = null;

  constructor(
    private readonly base = '/api/admin',
    private readonly fetcher: Fetcher = (...args) => fetch(...args),
  ) {}

  /** Modo local (wrangler pages dev): simula otro usuario con la cabecera x-admin-local-user. null = sin simulación. */
  setLocalUser(username: string | null): void {
    this.localUser = username;
  }

  getLocalUser(): string | null {
    return this.localUser;
  }

  me(): Promise<AdminUser> {
    return this.request<AdminUser>('GET', '/me');
  }

  /* Sesión (ADR-024) */

  login(body: LoginBody): Promise<AdminUser> {
    return this.request<AdminUser>('POST', '/auth/login', body);
  }

  logout(): Promise<{ ok: true }> {
    return this.request<{ ok: true }>('POST', '/auth/logout', {});
  }

  changePassword(body: ChangePasswordBody): Promise<AdminUser> {
    return this.request<AdminUser>('POST', '/auth/password', body);
  }

  /** Solo admin (ADR-025): contraseña temporal nueva para otro usuario. */
  resetPassword(body: ResetPasswordBody): Promise<ResetPasswordResult> {
    return this.request<ResetPasswordResult>('POST', '/users/reset', body);
  }

  catalog(): Promise<AdminCatalog> {
    return this.request<AdminCatalog>('GET', '/catalog');
  }

  deploy(): Promise<DeployStatus> {
    return this.request<DeployStatus>('GET', '/deploy');
  }

  /** Redes, número y mensajes de WhatsApp (ADR-041): admin y editor */
  settingsGet(): Promise<SettingsEntry> {
    return this.request<SettingsEntry>('GET', '/settings');
  }

  /** Solo lo que cambia; el número solo lo cambia el administrador (403 para el editor). commit null si no cambia nada. */
  settingsPatch(body: SettingsPatch): Promise<SettingsWriteResult> {
    return this.request<SettingsWriteResult>('PATCH', '/settings', body);
  }

  patch<K extends AdminKind>(kind: K, slug: string, body: KindPatch<K>): Promise<WriteResult<KindData<K>>> {
    return this.request<WriteResult<KindData<K>>>('PATCH', `/${kind}/${encodeURIComponent(slug)}`, body);
  }

  put<K extends AdminKind>(kind: K, slug: string, body: PutBody<KindData<K>>): Promise<WriteResult<KindData<K>>> {
    return this.request<WriteResult<KindData<K>>>('PUT', `/${kind}/${encodeURIComponent(slug)}`, body);
  }

  remove(kind: AdminKind, slug: string, body: DeleteBody): Promise<DeleteResult> {
    return this.request<DeleteResult>('DELETE', `/${kind}/${encodeURIComponent(slug)}`, body);
  }

  /* Blog (ADR-023, solo admin) */

  blogList(): Promise<BlogList> {
    return this.request<BlogList>('GET', '/blog');
  }

  blogGet(slug: string): Promise<BlogEntry> {
    return this.request<BlogEntry>('GET', `/blog/${encodeURIComponent(slug)}`);
  }

  blogPut(slug: string, body: BlogPutBody): Promise<BlogWriteResult> {
    return this.request<BlogWriteResult>('PUT', `/blog/${encodeURIComponent(slug)}`, body);
  }

  blogDelete(slug: string, body: DeleteBody): Promise<DeleteResult> {
    return this.request<DeleteResult>('DELETE', `/blog/${encodeURIComponent(slug)}`, body);
  }

  /** Subida de webp (blog) o PDF (manual / ficha técnica) al repositorio (ADR-023, solo admin) */
  upload(body: UploadBody): Promise<UploadResult> {
    return this.request<UploadResult>('POST', '/uploads', body);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.localUser) headers[LOCAL_USER_HEADER] = this.localUser;

    let res: Response;
    try {
      res = await this.fetcher(`${this.base}${path}`, {
        method,
        headers,
        credentials: 'same-origin',
        cache: 'no-store',
        // El API nunca redirige: una redirección es un perímetro externo (p. ej. Cloudflare Access, si está
        // activado) mandando a su login. Con 'follow' acabaría en un error CORS indistinguible de una caída.
        redirect: 'manual',
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      console.warn('[admin] sin conexión con el API:', e instanceof Error ? e.message : String(e));
      throw new AdminApiError(0, 'upstream', NO_CONNECTION_MESSAGE);
    }

    if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
      throw new AdminApiError(401, 'unauthorized', SESSION_EXPIRED_MESSAGE);
    }

    const text = await res.text();
    let json: unknown = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }

    if (!res.ok) {
      const err = (json && typeof json === 'object' && !Array.isArray(json) ? json : {}) as Partial<AdminError>;
      const code: AdminErrorCode = typeof err.code === 'string' && KNOWN_CODES.has(err.code) ? err.code : (CODE_BY_STATUS[res.status] ?? 'upstream');
      const message = typeof err.error === 'string' && err.error ? err.error : res.status === 401 ? SESSION_EXPIRED_MESSAGE : NO_RESPONSE_MESSAGE;
      const details = Array.isArray(err.details) ? err.details.filter((d): d is string => typeof d === 'string') : [];
      throw new AdminApiError(res.status, code, message, details);
    }
    // Un 200 que no es JSON (p. ej. una página HTML interpuesta) no es una respuesta del API
    if (json === null || typeof json !== 'object') {
      throw new AdminApiError(res.status, 'upstream', NO_RESPONSE_MESSAGE);
    }
    return json as T;
  }
}

/** Instancia compartida por las islas del panel */
export const adminApi = new AdminApiClient();
