// Aşama 4: yürüyüş. Kapanış gösterimi: kesinti sonrası rota tamamlanır, teslimde takip durur.
import type { AuthResponse, WsServerMessage } from "@patiyol/contracts";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { dispatchNotifications, MemoryPushProvider } from "../src/lib/notifications.ts";
import { SimulatedPaymentProvider } from "../src/lib/payments.ts";
import { markNoShows } from "../src/lib/walks.ts";
import {
  applyAsWalker,
  auth,
  createTestContext,
  decide,
  KADIKOY_CENTER,
  MODA,
  register,
  registerAdmin,
  resetData,
} from "./helpers.ts";

const payments = new SimulatedPaymentProvider();
const ctx = await createTestContext(payments);
const address = await ctx.app.listen({ port: 0, host: "127.0.0.1" });
const wsUrl = `${address.replace("http", "ws")}/ws`;

let admin: AuthResponse;
beforeEach(async () => {
  await resetData(ctx.db);
  admin = await registerAdmin(ctx);
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.db.end();
});

let n = 0;
const uid = (p = "id") => `${p}-${Date.now()}-${++n}`;

interface Walk {
  id: string;
  owner: AuthResponse;
  walker: AuthResponse;
  dogId: string;
}

/** Çevrimiçi gezdirici, köpekli sahip ve kabul edilmiş bir Hemen Gezdir rezervasyonu hazırlar. */
async function acceptedWalk(): Promise<Walk> {
  const walker = await register(ctx.app, "Ece");
  const walkerId = await applyAsWalker(ctx.app, walker, { serviceCenter: MODA, serviceRadiusKm: 3 }, []);
  await decide(ctx.app, admin, walkerId, "approve");
  await ctx.app.inject({
    method: "PUT",
    url: "/api/v1/walkers/me/presence",
    headers: auth(walker),
    payload: { online: true },
  });
  const owner = await register(ctx.app, "Deniz");
  const dog = await ctx.app.inject({
    method: "POST",
    url: "/api/v1/dogs",
    headers: auth(owner),
    payload: { name: "Zeytin", walkingNotes: "Alerjisi var" },
  });
  const dogId = dog.json().id as string;
  const q = await ctx.app.inject({
    method: "POST",
    url: "/api/v1/quotes",
    headers: auth(owner),
    payload: {
      mode: "instant",
      dogId,
      durationMinutes: 45,
      meetingPoint: KADIKOY_CENTER,
      meetingAddress: "Örnek Sokak No: 1, Kadıköy",
    },
  });
  const b = await ctx.app.inject({
    method: "POST",
    url: "/api/v1/bookings",
    headers: { ...auth(owner), "idempotency-key": uid("key") },
    payload: { mode: "instant", dogId, quoteId: q.json().id, paymentMethodId: "pm_test_ok" },
  });
  const id = b.json().id as string;
  const acc = await post(walker, id, "accept");
  expect(acc.statusCode).toBe(200);
  return { id, owner, walker, dogId };
}

async function walkInProgress() {
  const w = await acceptedWalk();
  expect((await post(w.walker, w.id, "start")).statusCode).toBe(200);
  return w;
}

const post = (s: AuthResponse, id: string, action: string, payload: object = {}) =>
  ctx.app.inject({ method: "POST", url: `/api/v1/bookings/${id}/${action}`, headers: auth(s), payload });

const get = (s: AuthResponse, url: string) =>
  ctx.app.inject({ method: "GET", url: `/api/v1/bookings/${url}`, headers: auth(s) });

const location = (i: number, at = new Date()) => ({
  clientEventId: uid("loc"),
  type: "location" as const,
  recordedAt: new Date(at.getTime() - (10 - i) * 1000).toISOString(),
  location: { lat: 40.99 + i / 10_000, lng: 29.03 + i / 10_000 },
  accuracyM: 8,
});

const postEvents = (s: AuthResponse, id: string, events: object[]) => post(s, id, "events", { events });

/** Başlangıcı geçmişe kaydırarak zamanın geçmesini canlandırır. */
const shiftStart = (id: string, minutesAgo: number) =>
  ctx.db.query(
    `UPDATE bookings SET start_at = now() - make_interval(mins => $2),
                         end_at = now() - make_interval(mins => $2) + interval '45 minutes'
      WHERE id = $1`,
    [id, minutesAgo],
  );

const paymentStatus = async (id: string) =>
  (
    await ctx.db.query<{ status: string }>(
      "SELECT status FROM payments WHERE booking_id = $1 AND kind = 'authorization'",
      [id],
    )
  ).rows[0]?.status;

const notificationsFor = async (userId: string) =>
  (
    await ctx.db.query<{ type: string; title: string; body: string }>(
      "SELECT type, title, body FROM notifications WHERE user_id = $1 ORDER BY created_at",
      [userId],
    )
  ).rows;

describe("başlatma ve teslim", () => {
  it("yalnız atanan gezdirici başlatır, sahip bildirim alır, rezervasyonda başlangıç görünür", async () => {
    const w = await acceptedWalk();
    const stranger = await register(ctx.app, "Yabancı");
    expect((await post(w.owner, w.id, "start")).statusCode).toBe(403);
    expect((await post(stranger, w.id, "start")).statusCode).toBe(403);
    const res = await post(w.walker, w.id, "start");
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("InProgress");
    expect((await post(w.walker, w.id, "start")).statusCode).toBe(409);

    const view = (await get(w.owner, w.id)).json();
    expect(view.status).toBe("InProgress");
    expect(view.startedAt).not.toBeNull();
    expect((await notificationsFor(w.owner.user.id)).map((x) => x.type)).toContain("walk.started");
    // Süren yürüyüşte sahip iptal edemez.
    expect((await post(w.owner, w.id, "cancel", { reason: "Vazgeçtim" })).statusCode).toBe(409);
  });

  it("planlanan başlangıçtan çok önce başlatılamaz", async () => {
    const w = await acceptedWalk();
    await ctx.db.query(
      "UPDATE bookings SET start_at = now() + interval '3 hours', end_at = now() + interval '4 hours' WHERE id = $1",
      [w.id],
    );
    const res = await post(w.walker, w.id, "start");
    expect(res.statusCode).toBe(409);
    expect(res.json().error.message).toContain("en erken");
  });

  it("teslimde yürüyüş tamamlanır ve gezdiricinin adres erişimi kapanır", async () => {
    const w = await walkInProgress();
    expect((await post(w.owner, w.id, "complete")).statusCode).toBe(403);
    const res = await post(w.walker, w.id, "complete");
    expect(res.json().status).toBe("Completed");
    const view = (await get(w.walker, w.id)).json();
    expect(view.completedAt).not.toBeNull();
    expect(view.meetingAddress).toBeNull();
    expect((await post(w.walker, w.id, "complete")).statusCode).toBe(409);
  });
});

describe("canlı olaylar", () => {
  it("T08: geri bağlanan sahip eksik olayları alır, tekrar gönderilen olay ikinci kez yazılmaz", async () => {
    const w = await walkInProgress();
    const batch = [0, 1, 2, 3, 4].map((i) => location(i));
    const first = await postEvents(w.walker, w.id, batch);
    expect(first.statusCode).toBe(201);
    expect(first.json().created).toBe(5);
    const all = (await get(w.owner, `${w.id}/events`)).json();
    expect(all.events).toHaveLength(5);
    const seen = all.events[1].seq;

    // Sahip 2. olaydan sonra koptu. Gezdirici bağlantısı da gidip geldi ve aynı paketi yeniden gönderdi.
    const retry = await postEvents(w.walker, w.id, [
      ...batch,
      { clientEventId: uid("water"), type: "water", recordedAt: new Date().toISOString() },
    ]);
    expect(retry.statusCode).toBe(201);
    expect(retry.json().created).toBe(1);
    expect(
      retry
        .json()
        .events.slice(0, 5)
        .map((e: { seq: number }) => e.seq),
    ).toEqual(all.events.map((e: { seq: number }) => e.seq));

    const missing = (await get(w.owner, `${w.id}/events?after=${seen}`)).json();
    expect(missing.events.map((e: { type: string }) => e.type)).toEqual([
      "location",
      "location",
      "location",
      "water",
    ]);
    expect(missing.lastSeq).toBe(missing.events.at(-1).seq);
    const count = await ctx.db.query("SELECT 1 FROM booking_events WHERE booking_id = $1", [w.id]);
    expect(count.rowCount).toBe(6);
  });

  it("olayları yalnız atanan gezdirici yazar, yalnız taraflar okur, zaman denetlenir", async () => {
    const w = await walkInProgress();
    const stranger = await register(ctx.app, "Yabancı");
    expect((await postEvents(w.owner, w.id, [location(1)])).statusCode).toBe(403);
    expect((await get(stranger, `${w.id}/events`)).statusCode).toBe(403);
    expect((await get(admin, `${w.id}/events`)).statusCode).toBe(200);
    const future = { ...location(1), recordedAt: new Date(Date.now() + 10 * 60_000).toISOString() };
    expect((await postEvents(w.walker, w.id, [future])).statusCode).toBe(422);
    const dup = location(1);
    expect((await postEvents(w.walker, w.id, [dup, dup])).statusCode).toBe(422);
  });

  it("başlamadan önce konum kabul edilmez", async () => {
    const w = await acceptedWalk();
    expect((await postEvents(w.walker, w.id, [location(1)])).statusCode).toBe(409);
  });

  it("T09: teslimden sonra gelen GPS reddedilir, geçmiş okunabilir kalır", async () => {
    const w = await walkInProgress();
    await postEvents(w.walker, w.id, [location(1)]);
    await post(w.walker, w.id, "complete");
    const late = await postEvents(w.walker, w.id, [location(2)]);
    expect(late.statusCode).toBe(409);
    const events = (await get(w.owner, `${w.id}/events`)).json().events;
    expect(events).toHaveLength(1);
  });
});

describe("gelmeme", () => {
  it("T15: bekleme süresi dolunca sahip bildirir, rezervasyon NoShow olur ve provizyon kalkar", async () => {
    const w = await acceptedWalk();
    await shiftStart(w.id, 5);
    const early = await post(w.owner, w.id, "no-show");
    expect(early.statusCode).toBe(409);
    expect(early.json().error.message).toContain("saatinden sonra");
    expect((await post(w.walker, w.id, "no-show")).statusCode).toBe(403);

    await shiftStart(w.id, 20);
    const res = await post(w.owner, w.id, "no-show");
    expect(res.json().status).toBe("NoShow");
    expect(await paymentStatus(w.id)).toBe("voided");
    const view = (await get(w.owner, w.id)).json();
    expect(view.endedReason).toContain("gelmedi");
    expect((await post(w.walker, w.id, "start")).statusCode).toBe(409);
  });

  it("T15: sahip bildirmezse arka plan işi NoShow yapar ve iki tarafa bildirir", async () => {
    const w = await acceptedWalk();
    await shiftStart(w.id, 20);
    expect(await markNoShows(ctx.db, payments, ctx.app.config.booking)).toEqual([]);
    await shiftStart(w.id, 31);
    expect(await markNoShows(ctx.db, payments, ctx.app.config.booking)).toEqual([w.id]);
    expect((await get(w.owner, w.id)).json().status).toBe("NoShow");
    expect(await paymentStatus(w.id)).toBe("voided");
    expect((await notificationsFor(w.owner.user.id)).map((x) => x.type)).toContain("booking.no_show");
    expect((await notificationsFor(w.walker.user.id)).map((x) => x.type)).toContain("booking.no_show");
  });

  it("başlamış yürüyüş arka plan işinden etkilenmez", async () => {
    const w = await walkInProgress();
    await shiftStart(w.id, 60);
    expect(await markNoShows(ctx.db, payments, ctx.app.config.booking)).toEqual([]);
    expect((await get(w.owner, w.id)).json().status).toBe("InProgress");
  });
});

describe("yarıda kesilen yürüyüş", () => {
  it("T16: köpek kaçınca Interrupted olur, konum yayını durur, son konumla olay kaydı açılır", async () => {
    const w = await walkInProgress();
    const last = location(5);
    await postEvents(w.walker, w.id, [location(1), last]);
    expect(
      (await post(w.owner, w.id, "interrupt", { reason: "dog_escaped", note: "Tasma koptu" })).statusCode,
    ).toBe(403);

    const res = await post(w.walker, w.id, "interrupt", { reason: "dog_escaped", note: "Tasma koptu" });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("Interrupted");
    expect((await postEvents(w.walker, w.id, [location(6)])).statusCode).toBe(409);

    const view = (await get(w.owner, w.id)).json();
    expect(view.status).toBe("Interrupted");
    expect(view.endedReason).toBe("Köpek kaçtı: Tasma koptu");

    const cases = (await get(w.owner, `${w.id}/cases`)).json().cases;
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({
      kind: "incident",
      status: "open",
      location: last.location,
      reporter: { role: "walker" },
    });
    const queue = await ctx.app.inject({ method: "GET", url: "/api/v1/admin/cases", headers: auth(admin) });
    expect(queue.json().cases[0].id).toBe(res.json().caseId);
    expect((await notificationsFor(admin.user.id)).map((x) => x.type)).toContain("case.opened");
    expect((await notificationsFor(w.owner.user.id)).map((x) => x.type)).toContain("walk.interrupted");
  });

  it("yönetici de yürüyüşü sonlandırabilir", async () => {
    const w = await walkInProgress();
    const res = await post(admin, w.id, "interrupt", { reason: "other", note: "Sahip ulaşılamıyor" });
    expect(res.json().status).toBe("Interrupted");
  });
});

describe("sohbet", () => {
  it("taraflar mesajlaşır, tekrar gönderim tek kayıt yazar, bildirimde içerik yoktur", async () => {
    const w = await acceptedWalk();
    const stranger = await register(ctx.app, "Yabancı");
    const clientMessageId = uid("msg");
    const sent = await post(w.owner, w.id, "messages", { clientMessageId, body: "Kapıdayım, zil bozuk" });
    expect(sent.statusCode).toBe(201);
    expect(sent.json().contactInfoWarning).toBe(false);
    const again = await post(w.owner, w.id, "messages", { clientMessageId, body: "Kapıdayım, zil bozuk" });
    expect(again.statusCode).toBe(200);
    expect(again.json().message.seq).toBe(sent.json().message.seq);

    const phone = await post(w.walker, w.id, "messages", {
      clientMessageId: uid("msg"),
      body: "Beni 0532 123 45 67'den ara",
    });
    expect(phone.json().contactInfoWarning).toBe(true);

    const list = (await get(w.walker, `${w.id}/messages`)).json();
    expect(list.messages.map((m: { senderRole: string; mine: boolean }) => [m.senderRole, m.mine])).toEqual([
      ["owner", false],
      ["walker", true],
    ]);
    expect((await get(stranger, `${w.id}/messages`)).statusCode).toBe(403);
    expect(
      (await post(stranger, w.id, "messages", { clientMessageId: uid("msg"), body: "Merhaba" })).statusCode,
    ).toBe(403);

    const note = (await notificationsFor(w.walker.user.id)).find((x) => x.type === "chat.message");
    expect(note?.body).not.toContain("zil");
  });

  it("yürüyüş bitince yeni mesaj yazılmaz, geçmiş okunur", async () => {
    const w = await walkInProgress();
    await post(w.owner, w.id, "messages", { clientMessageId: uid("msg"), body: "Kolay gelsin" });
    await post(w.walker, w.id, "complete");
    expect(
      (await post(w.owner, w.id, "messages", { clientMessageId: uid("msg"), body: "Teşekkürler" }))
        .statusCode,
    ).toBe(409);
    expect((await get(w.owner, `${w.id}/messages`)).json().messages).toHaveLength(1);
  });
});

// 1×1 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

describe("fotoğraf", () => {
  const upload = (s: AuthResponse, id: string, clientEventId: string, body: Buffer, type = "image/png") =>
    ctx.app.inject({
      method: "POST",
      url: `/api/v1/bookings/${id}/photos?clientEventId=${clientEventId}&recordedAt=${encodeURIComponent(new Date().toISOString())}`,
      headers: { ...auth(s), "content-type": type },
      payload: body,
    });

  it("gezdirici yükler, taraflar süreli imzalı bağlantıyla görür, tekrar yükleme yeni kayıt açmaz", async () => {
    const w = await walkInProgress();
    const clientEventId = uid("photo");
    const res = await upload(w.walker, w.id, clientEventId, PNG);
    expect(res.statusCode).toBe(201);
    const photo = res.json().photo as { url: string; expiresAt: string };
    expect(Date.parse(photo.expiresAt)).toBeGreaterThan(Date.now());

    const file = await ctx.app.inject({ method: "GET", url: photo.url });
    expect(file.statusCode).toBe(200);
    expect(file.headers["content-type"]).toBe("image/png");
    expect(file.rawPayload.equals(PNG)).toBe(true);

    const tampered = photo.url.replace(/sig=[^&]+/, "sig=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
    expect((await ctx.app.inject({ method: "GET", url: tampered })).statusCode).toBe(403);
    const expired = photo.url.replace(/exp=\d+/, "exp=1000");
    expect((await ctx.app.inject({ method: "GET", url: expired })).statusCode).toBe(403);

    const again = await upload(w.walker, w.id, clientEventId, PNG);
    expect(again.statusCode).toBe(200);
    expect(again.json().seq).toBe(res.json().seq);
    expect((await ctx.db.query("SELECT 1 FROM files")).rowCount).toBe(1);

    const events = (await get(w.owner, `${w.id}/events`)).json().events;
    expect(events[0].type).toBe("photo");
  });

  it("görsel olmayan dosya ve sahibin yüklemesi reddedilir", async () => {
    const w = await walkInProgress();
    expect(
      (await upload(w.walker, w.id, uid("photo"), Buffer.from("merhaba dunya, bu bir png degil"))).statusCode,
    ).toBe(415);
    expect((await upload(w.owner, w.id, uid("photo"), PNG)).statusCode).toBe(403);
  });
});

describe("SOS ve olay kayıtları", () => {
  const sos = (s: AuthResponse, id: string, key: string, payload: object = {}) =>
    ctx.app.inject({
      method: "POST",
      url: `/api/v1/bookings/${id}/cases`,
      headers: { ...auth(s), "idempotency-key": key },
      payload,
    });

  it("sahip SOS açar, yeniden deneme ikinci kayıt açmaz, takip sürer, yönetici üstlenip çözer", async () => {
    const w = await walkInProgress();
    const key = uid("sos-key");
    const body = { description: "Gezdiriciye ulaşamıyorum", location: MODA };
    const res = await sos(w.owner, w.id, key, body);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ kind: "sos", status: "open", reporter: { role: "owner" } });
    const retry = await sos(w.owner, w.id, key, body);
    expect(retry.json().id).toBe(res.json().id);
    expect((await ctx.db.query("SELECT 1 FROM cases")).rowCount).toBe(1);
    expect((await notificationsFor(admin.user.id)).map((x) => x.type)).toContain("case.sos");

    // SOS takibi durdurmaz.
    expect((await postEvents(w.walker, w.id, [location(1)])).statusCode).toBe(201);
    expect((await get(w.owner, w.id)).json().status).toBe("InProgress");

    const caseId = res.json().id as string;
    const patch = (s: AuthResponse, payload: object) =>
      ctx.app.inject({ method: "PATCH", url: `/api/v1/admin/cases/${caseId}`, headers: auth(s), payload });
    expect((await patch(w.owner, { action: "acknowledge" })).statusCode).toBe(403);

    const detail = await ctx.app.inject({
      method: "GET",
      url: `/api/v1/admin/cases/${caseId}`,
      headers: auth(admin),
    });
    expect(detail.json().booking).toMatchObject({ status: "InProgress", dogName: "Zeytin" });
    expect(detail.json().booking.lastLocation).not.toBeNull();

    const ack = await patch(admin, { action: "acknowledge" });
    expect(ack.json()).toMatchObject({ status: "acknowledged", assignee: { displayName: "Yönetici" } });
    expect((await patch(admin, { action: "resolve" })).statusCode).toBe(422);
    const done = await patch(admin, { action: "resolve", note: "Gezdiriciyle telefonda görüşüldü" });
    expect(done.json().status).toBe("resolved");
    expect((await patch(admin, { action: "resolve", note: "Tekrar" })).statusCode).toBe(409);
    const active = await ctx.app.inject({ method: "GET", url: "/api/v1/admin/cases", headers: auth(admin) });
    expect(active.json().cases).toHaveLength(0);
  });

  it("Idempotency-Key olmadan, yabancı tarafından veya bitmiş yürüyüşte SOS açılmaz", async () => {
    const w = await walkInProgress();
    const stranger = await register(ctx.app, "Yabancı");
    const noKey = await ctx.app.inject({
      method: "POST",
      url: `/api/v1/bookings/${w.id}/cases`,
      headers: auth(w.owner),
      payload: {},
    });
    expect(noKey.statusCode).toBe(422);
    expect((await sos(stranger, w.id, uid("sos-key"))).statusCode).toBe(403);
    await post(w.walker, w.id, "complete");
    expect((await sos(w.walker, w.id, uid("sos-key"))).statusCode).toBe(409);
  });

  it("açık SOS kuyrukta olay kaydından önce gelir", async () => {
    const a = await walkInProgress();
    await post(a.walker, a.id, "interrupt", { reason: "dog_injured", note: "Pati kesildi" });
    const b = await walkInProgress();
    await sos(b.walker, b.id, uid("sos-key"));
    const queue = (
      await ctx.app.inject({ method: "GET", url: "/api/v1/admin/cases", headers: auth(admin) })
    ).json();
    expect(queue.cases.map((c: { kind: string }) => c.kind)).toEqual(["sos", "incident"]);
  });
});

describe("bildirimler", () => {
  it("cihaz anahtarı olan kullanıcıya gönderilir, olmayan atlanır, hata yeniden denenir", async () => {
    const w = await acceptedWalk();
    const token = "ExponentPushToken[test-owner-0001]";
    const reg = await ctx.app.inject({
      method: "PUT",
      url: "/api/v1/me/push-tokens",
      headers: auth(w.owner),
      payload: { token, platform: "android" },
    });
    expect(reg.statusCode).toBe(204);
    const provider = new MemoryPushProvider();
    await dispatchNotifications(ctx.db, provider); // Kabul ve davet bildirimleri.

    provider.failNext = 1;
    await post(w.walker, w.id, "start");
    await dispatchNotifications(ctx.db, provider);
    const pending = await ctx.db.query<{ status: string; attempts: number }>(
      "SELECT status, attempts FROM notifications WHERE type = 'walk.started'",
    );
    expect(pending.rows[0]).toEqual({ status: "pending", attempts: 1 });

    await ctx.db.query("UPDATE notifications SET next_attempt_at = now() WHERE type = 'walk.started'");
    await dispatchNotifications(ctx.db, provider);
    const started = provider.sent.find((m) => m.data.type === "walk.started");
    expect(started).toMatchObject({ token, data: { bookingId: w.id } });

    // Bildirimlerde adres veya sağlık notu bulunmaz.
    for (const m of provider.sent) {
      expect(`${m.title} ${m.body}`).not.toContain("Örnek Sokak");
      expect(`${m.title} ${m.body}`).not.toContain("Alerji");
    }
    const walkerNotes = await ctx.db.query<{ status: string }>(
      "SELECT DISTINCT status FROM notifications WHERE user_id = $1",
      [w.walker.user.id],
    );
    expect(walkerNotes.rows).toEqual([{ status: "skipped" }]);
  });
});

// ---------- WebSocket ----------

class WsClient {
  private messages: WsServerMessage[] = [];
  private waiters: Array<{ pred: (m: WsServerMessage) => boolean; resolve: (m: WsServerMessage) => void }> =
    [];
  constructor(readonly ws: WebSocket) {
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString()) as WsServerMessage;
      const i = this.waiters.findIndex((w) => w.pred(msg));
      if (i >= 0) this.waiters.splice(i, 1)[0]!.resolve(msg);
      else this.messages.push(msg);
    });
  }
  static async open(session?: AuthResponse) {
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.once("open", res);
      ws.once("error", rej);
    });
    const c = new WsClient(ws);
    if (session) {
      c.send({ type: "auth", token: session.accessToken });
      await c.next((m) => m.type === "ready");
    }
    return c;
  }
  send(msg: object) {
    this.ws.send(JSON.stringify(msg));
  }
  next(pred: (m: WsServerMessage) => boolean, timeoutMs = 3000): Promise<WsServerMessage> {
    const i = this.messages.findIndex(pred);
    if (i >= 0) return Promise.resolve(this.messages.splice(i, 1)[0]!);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("WebSocket iletisi gelmedi")), timeoutMs);
      this.waiters.push({
        pred,
        resolve: (m) => {
          clearTimeout(t);
          resolve(m);
        },
      });
    });
  }
  close() {
    this.ws.close();
  }
}

describe("WebSocket", () => {
  it("sahip kanala katılır, gezdiricinin konumu ve mesajı sıra numarasıyla gelir, teslim durumu yayınlanır", async () => {
    const w = await walkInProgress();
    const owner = await WsClient.open(w.owner);
    const walker = await WsClient.open(w.walker);
    try {
      owner.send({ type: "booking.subscribe", bookingId: w.id });
      await owner.next((m) => m.type === "booking.subscribed");

      const loc = location(1);
      walker.send({
        type: "walk.location",
        bookingId: w.id,
        clientEventId: loc.clientEventId,
        recordedAt: loc.recordedAt,
        location: loc.location,
      });
      const got = await owner.next((m) => m.type === "walk.location");
      expect(got).toMatchObject({
        bookingId: w.id,
        event: { clientEventId: loc.clientEventId, location: loc.location },
      });
      expect((got as { event: { seq: number } }).event.seq).toBeGreaterThan(0);

      walker.send({
        type: "chat.message",
        bookingId: w.id,
        clientMessageId: uid("msg"),
        body: "Parka vardık",
      });
      const chat = await owner.next((m) => m.type === "chat.message");
      expect(chat).toMatchObject({ message: { body: "Parka vardık", senderRole: "walker" } });

      // REST ile gelen olay da kanala yayınlanır.
      await postEvents(w.walker, w.id, [
        { clientEventId: uid("toilet"), type: "toilet", recordedAt: new Date().toISOString() },
      ]);
      expect(await owner.next((m) => m.type === "walk.activity")).toMatchObject({
        event: { type: "toilet" },
      });

      await post(w.walker, w.id, "complete");
      expect(await owner.next((m) => m.type === "booking.updated")).toMatchObject({ status: "Completed" });

      // T09: teslimden sonra WebSocket üzerinden gelen konum da reddedilir.
      const late = location(2);
      walker.send({
        type: "walk.location",
        bookingId: w.id,
        clientEventId: late.clientEventId,
        recordedAt: late.recordedAt,
        location: late.location,
      });
      expect(await walker.next((m) => m.type === "error")).toMatchObject({
        code: "conflict",
        ref: late.clientEventId,
      });
    } finally {
      owner.close();
      walker.close();
    }
  });

  it("oturumsuz ileti ve yabancının aboneliği reddedilir", async () => {
    const w = await walkInProgress();
    const anon = await WsClient.open();
    const stranger = await WsClient.open(await register(ctx.app, "Yabancı"));
    try {
      anon.send({ type: "booking.subscribe", bookingId: w.id });
      expect(await anon.next((m) => m.type === "error")).toMatchObject({ code: "unauthorized" });
      anon.send({ type: "auth", token: "gecersiz-anahtar-123" });
      expect(await anon.next((m) => m.type === "error")).toMatchObject({ code: "unauthorized" });

      stranger.send({ type: "booking.subscribe", bookingId: w.id });
      expect(await stranger.next((m) => m.type === "error")).toMatchObject({ code: "forbidden" });
      expect(ctx.app.hub.subscriberCount(w.id)).toBe(0);
    } finally {
      anon.close();
      stranger.close();
    }
  });
});
