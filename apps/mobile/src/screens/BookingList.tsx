import type { Booking } from "@patiyol/contracts";
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { Api } from "../api.ts";
import { Button, Card, colors, ErrorText, Field, Muted, Title } from "../components/ui.tsx";
import { BOOKING_STATUS_LABEL, formatRange, formatTry } from "../lib/forms.ts";

/** Yürüyüş ekranının açılabildiği durumlar. */
const WALK_STATUSES: Booking["status"][] = ["Accepted", "InProgress", "Completed", "Interrupted", "NoShow"];

/** Sahip için "Rezervasyonlarım", gezdirici için "Talepler" listesi. */
export function BookingList({
  api,
  view: role,
  onOpenWalk,
}: {
  api: Api;
  view: "owner" | "walker";
  /** Yürüyüş ekranını açar. Ekran listenin yerine bütün sayfada gösterilir. */
  onOpenWalk: (bookingId: string) => void;
}) {
  const [items, setItems] = useState<Booking[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await api.listBookings(role)).bookings);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [api, role]);

  useEffect(() => {
    void load();
  }, [load]);

  const replace = (b: Booking) => setItems((prev) => prev?.map((x) => (x.id === b.id ? b : x)) ?? null);

  return (
    <Card>
      <Title>{role === "owner" ? "Rezervasyonlarım" : "Talepler ve işlerim"}</Title>
      {items === null && !error && <Muted>Yükleniyor…</Muted>}
      {items?.length === 0 && <Muted>{role === "owner" ? "Henüz talep açmadın." : "Henüz talep yok."}</Muted>}
      <ErrorText>{error}</ErrorText>
      {items?.map((b) => (
        <BookingRow key={b.id} api={api} booking={b} onChange={replace} onOpen={() => onOpenWalk(b.id)} />
      ))}
      <Button title="Yenile" variant="secondary" onPress={load} />
    </Card>
  );
}

function BookingRow({
  api,
  booking: b,
  onChange,
  onOpen,
}: {
  api: Api;
  booking: Booking;
  onChange: (b: Booking) => void;
  onOpen: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");

  async function run(name: string, fn: () => Promise<Booking>) {
    setBusy(name);
    setError(null);
    try {
      onChange(await fn());
      setCancelling(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const canCancel =
    (b.viewerRole === "owner" && (b.status === "Pending" || b.status === "Accepted")) ||
    (b.viewerRole === "walker" && b.status === "Accepted");
  const counterpart = b.viewerRole === "owner" ? b.walker?.displayName : b.owner.displayName;

  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8, gap: 4 }}>
      <Text style={{ fontWeight: "600", fontSize: 16 }}>
        🐕 {b.dog.name} · {counterpart}
      </Text>
      <Muted>{formatRange(b.start, b.end)}</Muted>
      <Text style={{ color: b.status === "Accepted" ? colors.brand : colors.text }}>
        {BOOKING_STATUS_LABEL[b.status] ?? b.status} ·{" "}
        {b.viewerRole === "owner"
          ? formatTry(b.price.amountMinor)
          : `kazanç ${formatTry(b.walkerAmountMinor)}`}
      </Text>
      {b.meetingAddress ? (
        <Muted>Adres: {b.meetingAddress}</Muted>
      ) : (
        b.viewerRole !== "owner" && <Muted>Yaklaşık bölge gösterilir, adres kabulden sonra açılır.</Muted>
      )}
      {b.dog.walkingNotes && b.viewerRole !== "owner" && <Muted>Not: {b.dog.walkingNotes}</Muted>}
      {b.cancelReason && <Muted>Gerekçe: {b.cancelReason}</Muted>}
      {b.viewerRole === "candidate" && b.status === "Pending" && (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Button
              title="Kabul et"
              busy={busy === "accept"}
              onPress={() => run("accept", () => api.acceptBooking(b.id))}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              title="Reddet"
              variant="secondary"
              busy={busy === "reject"}
              onPress={() => run("reject", () => api.rejectBooking(b.id))}
            />
          </View>
        </View>
      )}
      {b.viewerRole !== "candidate" && WALK_STATUSES.includes(b.status) && (
        <Button
          title={b.status === "InProgress" ? "Canlı yürüyüşü aç" : "Yürüyüş ekranını aç"}
          variant={b.status === "InProgress" ? "primary" : "secondary"}
          onPress={onOpen}
        />
      )}
      {canCancel &&
        (cancelling ? (
          <>
            <Field label="İptal gerekçesi" value={reason} onChangeText={setReason} />
            <Button
              title="İptali onayla"
              busy={busy === "cancel"}
              disabled={reason.trim().length < 3}
              onPress={() => run("cancel", () => api.cancelBooking(b.id, reason.trim()))}
            />
          </>
        ) : (
          <Button title="İptal et" variant="secondary" onPress={() => setCancelling(true)} />
        ))}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}
