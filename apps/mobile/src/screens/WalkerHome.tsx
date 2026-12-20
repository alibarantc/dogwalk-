import type { AvailabilitySlot, WalkerProfile } from "@patiyol/contracts";
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { type Api, ApiRequestError } from "../api.ts";
import { Button, Card, colors, ErrorText, Field, Muted, Title } from "../components/ui.tsx";
import { describeFields, formatTry, isTimeOfDay, parseDecimal, parseTryToMinor } from "../lib/forms.ts";
import { BookingList } from "./BookingList.tsx";
import { WalkScreen } from "./WalkScreen.tsx";

const STATUS: Record<WalkerProfile["status"], { label: string; text: string; color: string }> = {
  pending: {
    label: "Onay bekliyor",
    text: "Başvurun inceleniyor. Onaylanana kadar aramalarda görünmezsin.",
    color: colors.warn,
  },
  approved: { label: "Onaylı", text: "Profilin aramalarda görünüyor.", color: colors.brand },
  rejected: {
    label: "Reddedildi",
    text: "Eksikleri düzeltip başvurunu yeniden gönderebilirsin.",
    color: colors.danger,
  },
  suspended: {
    label: "Askıda",
    text: "Profilin geçici olarak aramalardan kaldırıldı. Destek ekibiyle iletişime geç.",
    color: colors.danger,
  },
};

const WEEKDAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

export function WalkerHome({ api }: { api: Api }) {
  const [profile, setProfile] = useState<WalkerProfile | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [walkId, setWalkId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setProfile(await api.myWalkerProfile());
    } catch (err) {
      setError((err as Error).message);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  if (profile === undefined) {
    return <Card>{error ? <ErrorText>{error}</ErrorText> : <Muted>Yükleniyor…</Muted>}</Card>;
  }

  if (walkId) return <WalkScreen api={api} bookingId={walkId} onClose={() => setWalkId(null)} />;

  const canApply = !profile || profile.status === "pending" || profile.status === "rejected";

  return (
    <View>
      {profile && (
        <Card>
          <Title>Gezdirici profilim</Title>
          <Text style={{ color: STATUS[profile.status].color, fontWeight: "600" }}>
            {STATUS[profile.status].label}
          </Text>
          <Muted>{STATUS[profile.status].text}</Muted>
          {profile.lastDecisionReason && profile.status !== "pending" && (
            <Muted>Gerekçe: {profile.lastDecisionReason}</Muted>
          )}
          <Muted>
            {formatTry(profile.hourlyRateMinor)}/saat · {profile.serviceRadiusKm} km hizmet alanı
          </Muted>
          {profile.status === "approved" && <PresenceToggle api={api} initialUntil={profile.onlineUntil} />}
          {canApply && !editing && (
            <Button
              title={profile.status === "rejected" ? "Düzelt ve yeniden gönder" : "Başvuruyu düzenle"}
              variant="secondary"
              onPress={() => setEditing(true)}
            />
          )}
        </Card>
      )}
      {(!profile || editing) && canApply && (
        <ApplicationForm
          api={api}
          initial={profile}
          onSaved={(p) => {
            setProfile(p);
            setEditing(false);
          }}
        />
      )}
      {profile && profile.status !== "rejected" && (
        <BookingList api={api} view="walker" onOpenWalk={setWalkId} />
      )}
      {profile && (
        <AvailabilityEditor api={api} slots={profile.availability} onSaved={(p) => setProfile(p)} />
      )}
    </View>
  );
}

function ApplicationForm({
  api,
  initial,
  onSaved,
}: {
  api: Api;
  initial: WalkerProfile | null;
  onSaved: (p: WalkerProfile) => void;
}) {
  const [bio, setBio] = useState(initial?.bio ?? "");
  const [experience, setExperience] = useState(initial?.experience ?? "");
  const [rate, setRate] = useState(initial ? String(initial.hourlyRateMinor / 100) : "");
  const [radius, setRadius] = useState(initial ? String(initial.serviceRadiusKm) : "2");
  const [lat, setLat] = useState(initial ? String(initial.serviceCenter.lat) : "");
  const [lng, setLng] = useState(initial ? String(initial.serviceCenter.lng) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const hourlyRateMinor = parseTryToMinor(rate);
    const serviceRadiusKm = parseDecimal(radius);
    const latN = parseDecimal(lat);
    const lngN = parseDecimal(lng);
    if (hourlyRateMinor === null) return setError("Saatlik ücreti TL olarak girin, ör. 400");
    if (serviceRadiusKm === null) return setError("Hizmet yarıçapını km olarak girin");
    if (latN === null || lngN === null) return setError("Hizmet merkezini koordinat olarak girin");
    setBusy(true);
    setError(null);
    try {
      const profile = await api.applyAsWalker({
        bio: bio.trim(),
        ...(experience.trim() ? { experience: experience.trim() } : {}),
        hourlyRateMinor,
        serviceRadiusKm,
        serviceCenter: { lat: latN, lng: lngN },
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Istanbul",
      });
      onSaved(profile);
    } catch (err) {
      const fields =
        err instanceof ApiRequestError
          ? describeFields(err.fields, {
              bio: "Tanıtım",
              hourlyRateMinor: "Ücret",
              serviceRadiusKm: "Yarıçap",
              "serviceCenter.lat": "Enlem",
              "serviceCenter.lng": "Boylam",
            })
          : null;
      setError(fields ?? (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Title>{initial ? "Başvurunu güncelle" : "Gezdirici olarak başvur"}</Title>
      <Muted>
        Köpek profillerin olduğu gibi kalır. Başvurun yönetici onayından sonra aramalarda görünür.
      </Muted>
      <Field label="Kendini tanıt (en az 20 karakter)" value={bio} onChangeText={setBio} multiline />
      <Field label="Deneyim (isteğe bağlı)" value={experience} onChangeText={setExperience} multiline />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Saatlik ücret (TL)" value={rate} onChangeText={setRate} keyboardType="decimal-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Yarıçap (km)" value={radius} onChangeText={setRadius} keyboardType="decimal-pad" />
        </View>
      </View>
      <Muted>Hizmet merkezi (harita seçimi sonraki aşamada gelecek)</Muted>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Enlem" value={lat} onChangeText={setLat} keyboardType="numbers-and-punctuation" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Boylam" value={lng} onChangeText={setLng} keyboardType="numbers-and-punctuation" />
        </View>
      </View>
      <ErrorText>{error}</ErrorText>
      <Button title="Başvuruyu gönder" onPress={submit} busy={busy} />
    </Card>
  );
}

/** Basit haftalık takvim: seçilen günlere aynı saat aralığı uygulanır. */
function AvailabilityEditor({
  api,
  slots,
  onSaved,
}: {
  api: Api;
  slots: AvailabilitySlot[];
  onSaved: (p: WalkerProfile) => void;
}) {
  const [days, setDays] = useState<Set<number>>(() => new Set(slots.map((s) => s.weekday)));
  const [start, setStart] = useState(slots[0]?.start ?? "09:00");
  const [end, setEnd] = useState(slots[0]?.end ?? "18:00");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const toggle = (d: number) =>
    setDays((prev) => {
      const next = new Set(prev);
      if (next.has(d)) next.delete(d);
      else next.add(d);
      return next;
    });

  async function save() {
    if (!isTimeOfDay(start) || !isTimeOfDay(end)) return setError("Saatleri SS:DD biçiminde girin");
    if (start >= end) return setError("Başlangıç bitişten önce olmalı");
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const profile = await api.putAvailability({
        slots: [...days].sort().map((weekday) => ({ weekday, start, end })),
      });
      onSaved(profile);
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Title>Haftalık müsaitlik</Title>
      {slots.length > 1 && new Set(slots.map((s) => `${s.start}-${s.end}`)).size > 1 && (
        <Muted>Farklı saatli aralıkların var. Kaydedersen seçili günlere tek aralık uygulanır.</Muted>
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {WEEKDAYS.map((label, i) => {
          const d = i + 1;
          const on = days.has(d);
          return (
            <Pressable
              key={label}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => toggle(d)}
              style={{
                paddingVertical: 6,
                paddingHorizontal: 12,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: colors.brand,
                backgroundColor: on ? colors.brand : "#fff",
              }}
            >
              <Text style={{ color: on ? "#fff" : colors.brand }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Başlangıç" value={start} onChangeText={setStart} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Bitiş" value={end} onChangeText={setEnd} />
        </View>
      </View>
      <ErrorText>{error}</ErrorText>
      {saved && <Muted>Takvim kaydedildi.</Muted>}
      <Button title="Takvimi kaydet" onPress={save} busy={busy} />
    </Card>
  );
}

/**
 * Hemen Gezdir davetleri için çevrimiçi anahtarı. Sunucu çevrimiçi durumu süreli tutar,
 * uygulama açık kaldıkça birkaç dakikada bir yeniler.
 */
function PresenceToggle({ api, initialUntil }: { api: Api; initialUntil: string | null }) {
  const [online, setOnline] = useState(initialUntil !== null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!online) return;
    const timer = setInterval(() => {
      api.setPresence(true).catch(() => setOnline(false));
    }, 5 * 60_000);
    return () => clearInterval(timer);
  }, [api, online]);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      setOnline((await api.setPresence(!online)).online);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: online ? colors.brand : colors.muted, fontWeight: "600" }}>
        {online ? "● Çevrimiçi: Hemen Gezdir davetleri alıyorsun" : "○ Çevrimdışı"}
      </Text>
      <ErrorText>{error}</ErrorText>
      <Button
        title={online ? "Çevrimdışı ol" : "Çevrimiçi ol"}
        variant={online ? "secondary" : "primary"}
        busy={busy}
        onPress={toggle}
      />
    </View>
  );
}
