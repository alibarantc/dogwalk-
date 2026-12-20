import type { Booking, Case, ChatMessage, InterruptReason, WalkEvent } from "@patiyol/contracts";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Linking, Text, View } from "react-native";
import type { Api } from "../api.ts";
import { Button, Card, colors, ErrorText, Field, Muted, Segmented, Title } from "../components/ui.tsx";
import { BOOKING_STATUS_LABEL, formatRange, newIdempotencyKey } from "../lib/forms.ts";
import {
  ACTIVITY_LABEL,
  describeFreshness,
  EventOutbox,
  formatElapsed,
  lastSeqOf,
  mergeEvents,
  newClientId,
  type PendingEvent,
  routeLengthKm,
  routePoints,
} from "../lib/walk.ts";
import { BookingChannel } from "../realtime.ts";

const LIVE: Booking["status"][] = ["InProgress"];
const CHAT_OPEN: Booking["status"][] = ["Accepted", "InProgress"];
const FLUSH_MS = 10_000;

/** Yürüyüş ekranı: durum, canlı konum, aktiviteler, fotoğraf, sohbet ve SOS. Sahip ve gezdirici ortak kullanır. */
export function WalkScreen({
  api,
  bookingId,
  onClose,
}: {
  api: Api;
  bookingId: string;
  onClose: () => void;
}) {
  const [booking, setBooking] = useState<Booking | null>(null);
  const [events, setEvents] = useState<WalkEvent[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const eventsRef = useRef<WalkEvent[]>([]);
  const messagesRef = useRef<ChatMessage[]>([]);
  const channelRef = useRef<BookingChannel | null>(null);

  const reloadBooking = useCallback(async () => {
    try {
      setBooking(await api.getBooking(bookingId));
    } catch (err) {
      setError((err as Error).message);
    }
  }, [api, bookingId]);

  const addEvents = useCallback((incoming: WalkEvent[]) => {
    eventsRef.current = mergeEvents(eventsRef.current, incoming);
    setEvents(eventsRef.current);
  }, []);

  const addMessages = useCallback((incoming: ChatMessage[]) => {
    const bySeq = new Map(messagesRef.current.map((m) => [m.seq, m]));
    for (const m of incoming) bySeq.set(m.seq, m);
    messagesRef.current = [...bySeq.values()].sort((a, b) => a.seq - b.seq);
    setMessages(messagesRef.current);
  }, []);

  // Eksikler son görülen sıra numarasından itibaren istenir (bağlantı kopup geldiğinde de).
  const catchUp = useCallback(async () => {
    try {
      let after = lastSeqOf(eventsRef.current);
      for (;;) {
        const page = await api.listEvents(bookingId, after);
        addEvents(page.events);
        if (page.events.length < 500) break;
        after = page.lastSeq;
      }
      const msgs = await api.listMessages(bookingId, messagesRef.current.at(-1)?.seq ?? 0);
      addMessages(msgs.messages);
    } catch {
      // Bağlantı yoksa sonraki bağlanmada yeniden denenir.
    }
  }, [api, bookingId, addEvents, addMessages]);

  useEffect(() => {
    void reloadBooking();
    void catchUp();
    const me = api.userId();
    const channel = new BookingChannel({
      baseUrl: api.baseUrl,
      bookingId,
      getToken: api.accessToken,
      refreshToken: api.refreshSession,
      onStatus: setConnected,
      onReady: () => {
        void catchUp();
        void reloadBooking();
      },
      onMessage: (msg) => {
        if (msg.type === "walk.location" || msg.type === "walk.activity") addEvents([msg.event]);
        else if (msg.type === "chat.message") {
          // Kendi mesajımız sunucu yanıtıyla da eklenir. İkisi sıra numarasıyla birleşir.
          const { senderId, ...m } = msg.message;
          addMessages([{ ...m, mine: senderId === me }]);
        } else if (msg.type === "booking.updated") void reloadBooking();
      },
    });
    channelRef.current = channel;
    channel.start();
    const timer = setInterval(() => setTick((t) => t + 1), 15_000);
    return () => {
      channel.stop();
      clearInterval(timer);
    };
  }, [api, bookingId, catchUp, reloadBooking, addEvents, addMessages]);

  if (!booking) {
    return (
      <Card>
        <Muted>{error ?? "Yükleniyor…"}</Muted>
        <Button title="Geri" variant="secondary" onPress={onClose} />
      </Card>
    );
  }

  const role = booking.viewerRole;
  const counterpart = role === "owner" ? booking.walker?.displayName : booking.owner.displayName;

  return (
    <View>
      <Card>
        <Title>
          🐕 {booking.dog.name} · {counterpart}
        </Title>
        <Muted>{formatRange(booking.start, booking.end)}</Muted>
        <Text style={{ fontWeight: "600", color: colors.brand }}>
          {BOOKING_STATUS_LABEL[booking.status] ?? booking.status}
          {booking.status === "InProgress" && booking.startedAt
            ? ` · ${formatElapsed(booking.startedAt)} geçti`
            : ""}
        </Text>
        {booking.status === "InProgress" && Date.now() > Date.parse(booking.end) && (
          <Text style={{ color: colors.warn }}>
            Planlanan süre doldu. Köpek teslim edilince yürüyüşü tamamlayın.
          </Text>
        )}
        {booking.endedReason && <Muted>Gerekçe: {booking.endedReason}</Muted>}
        {booking.meetingAddress && <Muted>Buluşma: {booking.meetingAddress}</Muted>}
        <Text style={{ color: connected ? colors.brand : colors.warn }}>
          {connected ? "● Canlı bağlantı açık" : "○ Canlı bağlantı yok, yeniden bağlanılıyor"}
        </Text>
        <ErrorText>{error}</ErrorText>
        <Button title="Listeye dön" variant="secondary" onPress={onClose} />
      </Card>

      {role === "walker" && (
        <WalkerControls api={api} booking={booking} onChanged={reloadBooking} onEvents={addEvents} />
      )}
      {role === "owner" && <OwnerControls api={api} booking={booking} onChanged={reloadBooking} />}
      <LiveSection api={api} events={events} live={LIVE.includes(booking.status)} />
      <ChatSection
        api={api}
        bookingId={bookingId}
        open={CHAT_OPEN.includes(booking.status)}
        messages={messages}
        onSent={(m) => addMessages([m])}
      />
      {CHAT_OPEN.includes(booking.status) && <SosSection api={api} bookingId={bookingId} />}
    </View>
  );
}

function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, setError, run };
}

const INTERRUPT_OPTIONS: { value: InterruptReason; label: string }[] = [
  { value: "dog_escaped", label: "Kaçtı" },
  { value: "dog_injured", label: "Yaralandı" },
  { value: "walker_emergency", label: "Acil durum" },
  { value: "other", label: "Diğer" },
];

function WalkerControls({
  api,
  booking: b,
  onChanged,
  onEvents,
}: {
  api: Api;
  booking: Booking;
  onChanged: () => Promise<void>;
  onEvents: (e: WalkEvent[]) => void;
}) {
  const { busy, error, setError, run } = useAction();
  const [note, setNote] = useState("");
  const [ending, setEnding] = useState(false);
  const [reason, setReason] = useState<InterruptReason>("dog_escaped");
  const [reasonNote, setReasonNote] = useState("");
  const [pending, setPending] = useState(0);
  const [tracking, setTracking] = useState<"off" | "on" | "denied">("off");
  const live = b.status === "InProgress";

  const outbox = useMemo(
    () =>
      new EventOutbox(async (batch: PendingEvent[]) => {
        const res = await api.postEvents(b.id, batch);
        onEvents(res.events);
      }),
    [api, b.id, onEvents],
  );

  const flush = useCallback(async () => {
    try {
      await outbox.flush();
    } catch (err) {
      // 409: yürüyüş bitti, sunucu yeni olay kabul etmiyor. Kuyruk boşaltılır.
      if ((err as { status?: number }).status === 409) outbox.clear();
    }
    setPending(outbox.size);
  }, [outbox]);

  // Yürüyüş sürerken ön planda konum izlenir. Teslim veya sonlandırmayla izleme durur.
  useEffect(() => {
    if (!live) return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    (async () => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        setTracking("denied");
        return;
      }
      if (cancelled) return;
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, timeInterval: 15_000, distanceInterval: 10 },
        (pos) => {
          outbox.push({
            clientEventId: newClientId("loc"),
            type: "location",
            recordedAt: new Date(pos.timestamp).toISOString(),
            location: { lat: pos.coords.latitude, lng: pos.coords.longitude },
            ...(pos.coords.accuracy != null ? { accuracyM: Math.round(pos.coords.accuracy) } : {}),
          });
          setPending(outbox.size);
        },
      );
      setTracking("on");
    })().catch(() => setTracking("denied"));
    const timer = setInterval(() => void flush(), FLUSH_MS);
    return () => {
      cancelled = true;
      sub?.remove();
      clearInterval(timer);
      setTracking("off");
    };
  }, [live, outbox, flush]);

  const activity = (type: "water" | "toilet" | "play" | "note") => {
    outbox.push({
      clientEventId: newClientId(type),
      type,
      recordedAt: new Date().toISOString(),
      ...(type === "note" ? { note: note.trim() } : {}),
    });
    if (type === "note") setNote("");
    setPending(outbox.size);
    void flush();
  };

  const photo = () =>
    run("photo", async () => {
      const cam = await ImagePicker.requestCameraPermissionsAsync();
      const result = cam.granted
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.6 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6 });
      const asset = result.canceled ? null : result.assets[0];
      if (!asset) return;
      const blob = await (await fetch(asset.uri)).blob();
      const event = await api.uploadPhoto(
        b.id,
        newClientId("photo"),
        new Date().toISOString(),
        blob,
        asset.mimeType ?? "image/jpeg",
      );
      onEvents([event]);
    });

  return (
    <Card>
      <Title>Yürüyüş</Title>
      {b.status === "Accepted" && (
        <>
          <Muted>Köpeği teslim aldığında yürüyüşü başlat. Konum yalnız yürüyüş sırasında paylaşılır.</Muted>
          <Button
            title="Teslim aldım, başlat"
            busy={busy === "start"}
            onPress={() =>
              run("start", async () => {
                await api.startWalk(b.id);
                await onChanged();
              })
            }
          />
        </>
      )}
      {live && (
        <>
          <Muted>
            {tracking === "on"
              ? "Konum paylaşılıyor."
              : tracking === "denied"
                ? "Konum izni verilmedi. Sahip rotayı göremez, ayarlardan izin verebilirsin."
                : "Konum izni isteniyor…"}
            {pending ? ` Gönderilmeyi bekleyen ${pending} kayıt var.` : ""}
          </Muted>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {(["water", "toilet", "play"] as const).map((t) => (
              <View key={t} style={{ flex: 1 }}>
                <Button title={ACTIVITY_LABEL[t]} variant="secondary" onPress={() => activity(t)} />
              </View>
            ))}
          </View>
          <Field
            label="Not"
            value={note}
            onChangeText={setNote}
            placeholder="Örneğin: parkta 10 dk dinlendik"
          />
          <Button
            title="Notu ekle"
            variant="secondary"
            disabled={!note.trim()}
            onPress={() => activity("note")}
          />
          <Button title="📷 Fotoğraf ekle" variant="secondary" busy={busy === "photo"} onPress={photo} />
          <Button
            title="Köpeği teslim ettim, tamamla"
            busy={busy === "complete"}
            onPress={() =>
              run("complete", async () => {
                await flush();
                await api.completeWalk(b.id);
                await onChanged();
              })
            }
          />
          {ending ? (
            <>
              <Muted>Yürüyüş sürdürülemiyorsa sonlandır. Operasyon ekibi için olay kaydı açılır.</Muted>
              <Segmented options={INTERRUPT_OPTIONS} value={reason} onChange={setReason} />
              <Field label="Ne oldu?" value={reasonNote} onChangeText={setReasonNote} multiline />
              <Button
                title="Yürüyüşü sonlandır"
                busy={busy === "interrupt"}
                disabled={reasonNote.trim().length < 3}
                onPress={() =>
                  run("interrupt", async () => {
                    await flush();
                    await api.interruptWalk(b.id, { reason, note: reasonNote.trim() });
                    setEnding(false);
                    await onChanged();
                  })
                }
              />
              <Button title="Vazgeç" variant="secondary" onPress={() => setEnding(false)} />
            </>
          ) : (
            <Button
              title="Sorun var, yürüyüşü sonlandır"
              variant="secondary"
              onPress={() => {
                setError(null);
                setEnding(true);
              }}
            />
          )}
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function OwnerControls({
  api,
  booking: b,
  onChanged,
}: {
  api: Api;
  booking: Booking;
  onChanged: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  if (b.status !== "Accepted" || Date.now() < Date.parse(b.start)) return null;
  return (
    <Card>
      <Title>Gezdirici gelmedi mi?</Title>
      <Muted>
        Başlangıç saatinden bir süre sonra bildirebilirsin. Ödeme provizyonu kaldırılır ve yeni gezdirici
        arayabilirsin.
      </Muted>
      <Button
        title="Gezdirici gelmedi"
        variant="secondary"
        busy={busy === "noshow"}
        onPress={() =>
          run("noshow", async () => {
            await api.reportNoShow(b.id);
            await onChanged();
          })
        }
      />
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function LiveSection({ api, events, live }: { api: Api; events: WalkEvent[]; live: boolean }) {
  const points = routePoints(events);
  const last = points.at(-1);
  const activities = events.filter((e) => e.type !== "location");
  if (!points.length && !activities.length) {
    return (
      <Card>
        <Title>Rota ve aktiviteler</Title>
        <Muted>{live ? "Henüz konum gelmedi." : "Yürüyüş başladığında rota burada görünür."}</Muted>
      </Card>
    );
  }
  const fresh = last ? describeFreshness(last.at) : null;
  return (
    <Card>
      <Title>Rota ve aktiviteler</Title>
      {last && fresh && (
        <>
          <Text style={{ color: fresh.stale && live ? colors.warn : colors.text }}>
            {fresh.label}
            {fresh.stale && live ? " · konum güncel olmayabilir" : ""}
          </Text>
          <Muted>
            {points.length} ölçüm · yaklaşık {routeLengthKm(points).toFixed(2).replace(".", ",")} km
          </Muted>
          <Button
            title="Son konumu haritada aç"
            variant="secondary"
            onPress={() =>
              void Linking.openURL(
                `https://www.openstreetmap.org/?mlat=${last.lat}&mlon=${last.lng}#map=17/${last.lat}/${last.lng}`,
              )
            }
          />
        </>
      )}
      {activities.map((e) => (
        <View key={e.seq} style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 6, gap: 4 }}>
          <Text>
            {new Date(e.recordedAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })} ·{" "}
            {ACTIVITY_LABEL[e.type]}
          </Text>
          {e.note && <Muted>{e.note}</Muted>}
          {e.photo && (
            <Image
              source={{ uri: api.fileUrl(e.photo.url) }}
              style={{ width: "100%", height: 200, borderRadius: 8 }}
              accessibilityLabel="Yürüyüş fotoğrafı"
            />
          )}
        </View>
      ))}
    </Card>
  );
}

function ChatSection({
  api,
  bookingId,
  open,
  messages,
  onSent,
}: {
  api: Api;
  bookingId: string;
  open: boolean;
  messages: ChatMessage[];
  onSent: (m: ChatMessage) => void;
}) {
  const [text, setText] = useState("");
  const [warning, setWarning] = useState(false);
  const { busy, error, run } = useAction();
  const pendingId = useRef<string | null>(null);

  const send = () =>
    run("send", async () => {
      // Aynı mesajın yeniden denemesinde aynı kimlik kullanılır.
      pendingId.current ??= newClientId("msg");
      const res = await api.sendMessage(bookingId, { clientMessageId: pendingId.current, body: text.trim() });
      pendingId.current = null;
      onSent(res.message);
      setWarning(res.contactInfoWarning);
      setText("");
    });

  return (
    <Card>
      <Title>Sohbet</Title>
      {!messages.length && <Muted>Henüz mesaj yok.</Muted>}
      {messages.map((m) => (
        <View
          key={m.seq}
          style={{
            alignSelf: m.mine ? "flex-end" : "flex-start",
            backgroundColor: m.mine ? colors.brandSoft : colors.bg,
            borderRadius: 10,
            padding: 8,
            maxWidth: "85%",
          }}
        >
          <Muted>
            {m.mine ? "Sen" : m.senderName} ·{" "}
            {new Date(m.createdAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}
          </Muted>
          <Text>{m.body}</Text>
        </View>
      ))}
      {warning && (
        <Text style={{ color: colors.warn }}>
          Telefon numarası veya IBAN paylaşmanız gerekmez. Ödeme ve iletişim uygulama içinden yapılır.
        </Text>
      )}
      {open ? (
        <>
          <Field label="Mesaj" value={text} onChangeText={setText} />
          <Button title="Gönder" busy={busy === "send"} disabled={!text.trim()} onPress={send} />
        </>
      ) : (
        <Muted>Bu yürüyüşün sohbeti kapandı.</Muted>
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function SosSection({ api, bookingId }: { api: Api; bookingId: string }) {
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [result, setResult] = useState<Case | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const keyRef = useRef<string | null>(null);

  async function send() {
    setBusy(true);
    setFailed(null);
    // Yeniden denemelerde aynı anahtar: sunucu ikinci kayıt açmaz.
    keyRef.current ??= newIdempotencyKey();
    try {
      let location: { lat: number; lng: number } | undefined;
      let locationRecordedAt: string | undefined;
      const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (perm?.granted) {
        const pos = await Location.getLastKnownPositionAsync().catch(() => null);
        if (pos) {
          location = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          locationRecordedAt = new Date(pos.timestamp).toISOString();
        }
      }
      const c = await api.openSos(
        bookingId,
        {
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(location ? { location, locationRecordedAt } : {}),
        },
        keyRef.current,
      );
      setResult(c);
      keyRef.current = null;
    } catch (err) {
      // Sunucu kaydı doğrulamadan başarı gösterilmez.
      setFailed((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const callEmergency = () => void Linking.openURL("tel:112");
  const findVet = () => void Linking.openURL("https://www.openstreetmap.org/search?query=veteriner");

  return (
    <Card>
      <Title>🚨 Acil durum</Title>
      {result ? (
        <>
          <Text style={{ fontWeight: "600", color: colors.brand }}>
            SOS kaydı #{result.number} alındı. Operasyon ekibi bilgilendirildi.
          </Text>
          <Muted>Yürüyüş ve konum paylaşımı devam ediyor.</Muted>
        </>
      ) : open ? (
        <>
          <Field
            label="Kısaca ne oldu? (isteğe bağlı)"
            value={description}
            onChangeText={setDescription}
            multiline
          />
          <Button title="SOS gönder" busy={busy} onPress={send} />
          {failed && (
            <Text style={{ color: colors.danger }} accessibilityRole="alert">
              SOS iletilemedi: {failed}. Tekrar deneyin veya doğrudan arayın.
            </Text>
          )}
          <Button title="Vazgeç" variant="secondary" onPress={() => setOpen(false)} />
        </>
      ) : (
        <Button title="SOS bildir" onPress={() => setOpen(true)} />
      )}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button title="112'yi ara" variant="secondary" onPress={callEmergency} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Yakın veteriner" variant="secondary" onPress={findVet} />
        </View>
      </View>
    </Card>
  );
}
