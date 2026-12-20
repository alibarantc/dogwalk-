import type {
  ApiError,
  AuthResponse,
  Booking,
  BookingList,
  CreateBookingRequest,
  CreateDogRequest,
  CreateQuoteRequest,
  Dog,
  NearbyResponse,
  PresenceResponse,
  PutAvailabilityRequest,
  Quote,
  WalkerApplicationRequest,
  WalkerProfile,
} from "@patiyol/contracts";

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: ApiError | null,
  ) {
    super(body?.error.message ?? (status === 0 ? "Sunucuya ulaşılamadı" : `İstek başarısız (${status})`));
  }
  get fields() {
    return this.body?.error.fields;
  }
}

export interface SessionStore {
  get(): AuthResponse | null;
  set(session: AuthResponse | null): void;
}

/** Ortak API istemcisi. Erişim anahtarının süresi dolarsa bir kez yeniler. */
export function createApi(baseUrl: string, store: SessionStore) {
  const base = `${baseUrl.replace(/\/$/, "")}/api/v1`;

  async function send<T>(
    path: string,
    init: RequestInit & { extraHeaders?: Record<string, string> } = {},
    retry = true,
  ): Promise<T> {
    const session = store.get();
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        ...init,
        headers: {
          ...(init.body ? { "content-type": "application/json" } : {}),
          ...(session ? { authorization: `Bearer ${session.accessToken}` } : {}),
          ...init.extraHeaders,
        },
      });
    } catch {
      throw new ApiRequestError(0, null);
    }
    if (res.status === 401 && retry && session) {
      const refreshed = await fetch(`${base}/auth/refresh`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      }).catch(() => null);
      if (refreshed?.ok) {
        store.set((await refreshed.json()) as AuthResponse);
        return send<T>(path, init, false);
      }
      store.set(null);
    }
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new ApiRequestError(res.status, body as ApiError | null);
    return body as T;
  }

  const post = <T>(path: string, body: unknown, retry = true) =>
    send<T>(path, { method: "POST", body: JSON.stringify(body) }, retry);

  return {
    register: (email: string, password: string, displayName: string) =>
      post<AuthResponse>("/auth/register", { email, password, displayName }, false),
    login: (email: string, password: string) => post<AuthResponse>("/auth/login", { email, password }, false),
    listDogs: () => send<{ dogs: Dog[] }>("/dogs"),
    createDog: (dog: CreateDogRequest) => post<Dog>("/dogs", dog),
    myWalkerProfile: async (): Promise<WalkerProfile | null> => {
      try {
        return await send<WalkerProfile>("/walkers/me");
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 404) return null;
        throw err;
      }
    },
    applyAsWalker: (req: WalkerApplicationRequest) => post<WalkerProfile>("/walkers/applications", req),
    putAvailability: (req: PutAvailabilityRequest) =>
      send<WalkerProfile>("/walkers/me/availability", { method: "PUT", body: JSON.stringify(req) }),
    nearby: (q: { lat: number; lng: number; start: string; durationMinutes: number }) => {
      const params = new URLSearchParams({
        lat: String(q.lat),
        lng: String(q.lng),
        start: q.start,
        durationMinutes: String(q.durationMinutes),
      });
      return send<NearbyResponse>(`/walkers/nearby?${params.toString()}`);
    },
    setPresence: (online: boolean) =>
      send<PresenceResponse>("/walkers/me/presence", { method: "PUT", body: JSON.stringify({ online }) }),
    createQuote: (req: CreateQuoteRequest) => post<Quote>("/quotes", req),
    /** Aynı onay için tekrar denemede aynı anahtar gönderilmeli. */
    createBooking: (req: CreateBookingRequest, idempotencyKey: string) =>
      send<Booking>("/bookings", {
        method: "POST",
        body: JSON.stringify(req),
        extraHeaders: { "idempotency-key": idempotencyKey },
      }),
    listBookings: (role: "owner" | "walker") => send<BookingList>(`/bookings?role=${role}`),
    acceptBooking: (id: string) => post<Booking>(`/bookings/${id}/accept`, {}),
    rejectBooking: (id: string, reason?: string) =>
      post<Booking>(`/bookings/${id}/reject`, reason ? { reason } : {}),
    cancelBooking: (id: string, reason: string) => post<Booking>(`/bookings/${id}/cancel`, { reason }),
  };
}

export type Api = ReturnType<typeof createApi>;
