import type {
  AdminApplication,
  AdminApplicationList,
  ApiError,
  ApplicationDecision,
  AuthResponse,
  WalkerStatus,
} from "@pawwalk/contracts";

const BASE = `${import.meta.env.VITE_API_URL ?? ""}/api/v1`;
const STORAGE_KEY = "pawwalk-admin-session";

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: ApiError | null,
  ) {
    super(body?.error.message ?? `İstek başarısız (${status})`);
  }
}

export function loadSession(): AuthResponse | null {
  const raw = sessionStorage.getItem(STORAGE_KEY);
  return raw ? (JSON.parse(raw) as AuthResponse) : null;
}

export function saveSession(s: AuthResponse | null) {
  if (s) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  else sessionStorage.removeItem(STORAGE_KEY);
}

async function send<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const session = loadSession();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(session ? { authorization: `Bearer ${session.accessToken}` } : {}),
      ...init.headers,
    },
  });
  // Erişim anahtarının süresi dolduysa bir kez yenileyip tekrar dener.
  if (res.status === 401 && retry && session) {
    const refreshed = await fetch(`${BASE}/auth/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
    if (refreshed.ok) {
      saveSession((await refreshed.json()) as AuthResponse);
      return send<T>(path, init, false);
    }
    saveSession(null);
  }
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiRequestError(res.status, body as ApiError | null);
  return body as T;
}

export const api = {
  login: (email: string, password: string) =>
    send<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }, false),
  listApplications: (status?: WalkerStatus) =>
    send<AdminApplicationList>(`/admin/applications${status ? `?status=${status}` : ""}`),
  decide: (id: string, decision: ApplicationDecision, reason: string) =>
    send<AdminApplication>(`/admin/applications/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ decision, reason }),
    }),
};
