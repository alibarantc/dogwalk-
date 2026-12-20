import type {
  ApiError,
  AuthResponse,
  Booking,
  BookingList,
  Case,
  ChatMessageList,
  CreateBookingRequest,
  CreateDogRequest,
  CreateQuoteRequest,
  CreateSosRequest,
  Dog,
  InterruptBookingRequest,
  NearbyResponse,
  PresenceResponse,
  PutAvailabilityRequest,
  Quote,
  SendMessageRequest,
  WalkEvent,
  WalkEventList,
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

  /** Ham gövdeli istek (fotoğraf yükleme). */
  async function sendRaw<T>(path: string, body: Blob, contentType: string, retry = true): Promise<T> {
    const session = store.get();
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        method: "POST",
        body,
        headers: {
          "content-type": contentType,
          ...(session ? { authorization: `Bearer ${session.accessToken}` } : {}),
        },
      });
    } catch {
      throw new ApiRequestError(0, null);
    }
    if (res.status === 401 && retry && session) {
      // Anahtarı yenilemek için hafif bir istek gönderilir, ardından yükleme bir kez tekrarlanır.
      await send("/dogs").catch(() => null);
      return sendRaw<T>(path, body, contentType, false);
    }
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new ApiRequestError(res.status, json as ApiError | null);
    return json as T;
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

    // ---------- Yürüyüş (Aşama 4) ----------
    baseUrl: baseUrl.replace(/\/$/, ""),
    /** WebSocket kimliği için güncel erişim anahtarı. */
    accessToken: () => store.get()?.accessToken ?? null,
    userId: () => store.get()?.user.id ?? null,
    /** Süresi dolmuş anahtarı yeniler (hafif bir istekle). */
    refreshSession: () => send<unknown>("/dogs").then(() => store.get()?.accessToken ?? null),
    getBooking: (id: string) => send<Booking>(`/bookings/${id}`),
    startWalk: (id: string) => post<{ status: string }>(`/bookings/${id}/start`, {}),
    completeWalk: (id: string) => post<{ status: string }>(`/bookings/${id}/complete`, {}),
    reportNoShow: (id: string) => post<{ status: string }>(`/bookings/${id}/no-show`, {}),
    interruptWalk: (id: string, req: InterruptBookingRequest) =>
      post<{ status: string; caseId: string }>(`/bookings/${id}/interrupt`, req),
    listEvents: (id: string, after = 0) => send<WalkEventList>(`/bookings/${id}/events?after=${after}`),
    postEvents: (id: string, events: unknown[]) =>
      post<{ events: WalkEvent[]; created: number }>(`/bookings/${id}/events`, { events }),
    uploadPhoto: (id: string, clientEventId: string, recordedAt: string, data: Blob, contentType: string) =>
      sendRaw<WalkEvent>(
        `/bookings/${id}/photos?clientEventId=${encodeURIComponent(clientEventId)}&recordedAt=${encodeURIComponent(recordedAt)}`,
        data,
        contentType,
      ),
    /** Göreli dosya bağlantısını tam adrese çevirir. */
    fileUrl: (path: string) => `${baseUrl.replace(/\/$/, "")}${path}`,
    listMessages: (id: string, after = 0) => send<ChatMessageList>(`/bookings/${id}/messages?after=${after}`),
    sendMessage: (id: string, req: SendMessageRequest) =>
      post<{ message: ChatMessageList["messages"][number]; contactInfoWarning: boolean }>(
        `/bookings/${id}/messages`,
        req,
      ),
    listCases: (id: string) => send<{ cases: Case[] }>(`/bookings/${id}/cases`),
    /** SOS. Yeniden denemelerde aynı anahtar gönderilir, ikinci kayıt açılmaz. */
    openSos: (id: string, req: CreateSosRequest, idempotencyKey: string) =>
      send<Case>(`/bookings/${id}/cases`, {
        method: "POST",
        body: JSON.stringify(req),
        extraHeaders: { "idempotency-key": idempotencyKey },
      }),
    registerPushToken: (token: string, platform: "ios" | "android" | "web") =>
      send<void>("/me/push-tokens", { method: "PUT", body: JSON.stringify({ token, platform }) }),
    unregisterPushToken: (token: string) =>
      send<void>("/me/push-tokens", { method: "DELETE", body: JSON.stringify({ token }) }),
  };
}

export type Api = ReturnType<typeof createApi>;
