import type { Dog, NearbyWalker } from "@patiyol/contracts";
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { type Api, ApiRequestError } from "../api.ts";
import { Button, Card, ErrorText, Field, Muted, Segmented, Title } from "../components/ui.tsx";
import { describeFields, formatTry, localDateTimeToIso, parseDecimal, tomorrow } from "../lib/forms.ts";
import { BookingFlow, type SearchContext } from "./BookingFlow.tsx";
import { BookingList } from "./BookingList.tsx";
import { WalkScreen } from "./WalkScreen.tsx";

// Harita ve konum izni Aşama 2'de eklenecek. Şimdilik buluşma noktası koordinatla girilir.
const SAMPLE_POINT = { lat: "40.9909", lng: "29.0303" }; // Kadıköy, örnek konum

export function OwnerHome({ api }: { api: Api }) {
  const [refreshKey, setRefreshKey] = useState(0);
  const [walkId, setWalkId] = useState<string | null>(null);
  if (walkId) {
    return (
      <WalkScreen
        api={api}
        bookingId={walkId}
        onClose={() => {
          setWalkId(null);
          setRefreshKey((k) => k + 1);
        }}
      />
    );
  }
  return (
    <View>
      <DogsSection api={api} />
      <InstantSection api={api} onBooked={() => setRefreshKey((k) => k + 1)} />
      <SearchSection api={api} onBooked={() => setRefreshKey((k) => k + 1)} />
      <BookingList key={refreshKey} api={api} view="owner" onOpenWalk={setWalkId} />
    </View>
  );
}

function DogsSection({ api }: { api: Api }) {
  const [dogs, setDogs] = useState<Dog[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [breed, setBreed] = useState("");
  const [energy, setEnergy] = useState<"low" | "medium" | "high">("medium");
  const [walkingNotes, setWalkingNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setDogs((await api.listDogs()).dogs);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const dog = await api.createDog({
        name: name.trim(),
        ...(breed.trim() ? { breed: breed.trim() } : {}),
        energyLevel: energy,
        ...(walkingNotes.trim() ? { walkingNotes: walkingNotes.trim() } : {}),
      });
      setDogs((prev) => [...(prev ?? []), dog]);
      setAdding(false);
      setName("");
      setBreed("");
      setWalkingNotes("");
    } catch (err) {
      const fields =
        err instanceof ApiRequestError
          ? describeFields(err.fields, { name: "Ad", breed: "Cins", walkingNotes: "Notlar" })
          : null;
      setError(fields ?? (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Title>Köpeklerim</Title>
      {dogs === null && !error && <Muted>Yükleniyor…</Muted>}
      {dogs?.length === 0 && !adding && <Muted>Henüz köpek eklemedin.</Muted>}
      {dogs?.map((d) => (
        <View key={d.id}>
          <Text style={{ fontWeight: "600", fontSize: 16 }}>🐕 {d.name}</Text>
          <Muted>{[d.breed, d.walkingNotes].filter(Boolean).join(" · ") || "Ek bilgi yok"}</Muted>
        </View>
      ))}
      {adding ? (
        <>
          <Field label="Ad" value={name} onChangeText={setName} />
          <Field label="Cins (isteğe bağlı)" value={breed} onChangeText={setBreed} />
          <Muted>Enerji seviyesi</Muted>
          <Segmented
            options={[
              { value: "low", label: "Sakin" },
              { value: "medium", label: "Orta" },
              { value: "high", label: "Enerjik" },
            ]}
            value={energy}
            onChange={setEnergy}
          />
          <Field
            label="Yürüyüş notları (ör. yüksek sesten ürker)"
            value={walkingNotes}
            onChangeText={setWalkingNotes}
            multiline
          />
          <ErrorText>{error}</ErrorText>
          <Button title="Kaydet" onPress={save} busy={busy} disabled={!name.trim()} />
          <Button title="Vazgeç" variant="secondary" onPress={() => setAdding(false)} />
        </>
      ) : (
        <>
          <ErrorText>{error}</ErrorText>
          <Button title="Köpek ekle" variant="secondary" onPress={() => setAdding(true)} />
        </>
      )}
    </Card>
  );
}

/** Hemen Gezdir: o anda çevrimiçi yakın gezdiricilere aynı koşullarla davet gönderir. */
function InstantSection({ api, onBooked }: { api: Api; onBooked: () => void }) {
  const [open, setOpen] = useState(false);
  const [lat, setLat] = useState(SAMPLE_POINT.lat);
  const [lng, setLng] = useState(SAMPLE_POINT.lng);
  const [duration, setDuration] = useState<"30" | "45" | "60">("30");
  const [context, setContext] = useState<SearchContext | null>(null);
  const [error, setError] = useState<string | null>(null);

  function start() {
    const latN = parseDecimal(lat);
    const lngN = parseDecimal(lng);
    if (latN === null || lngN === null) return setError("Konumu ondalık koordinat olarak girin.");
    setError(null);
    setContext({ lat: latN, lng: lngN, start: null, durationMinutes: Number(duration) });
  }

  if (!open) {
    return (
      <Card>
        <Title>⚡ Hemen Gezdir</Title>
        <Muted>
          Şu anda çevrimiçi olan yakın gezdiricilere aynı anda davet gönder. İlk kabul eden gelir.
        </Muted>
        <Button title="Hemen Gezdir" onPress={() => setOpen(true)} />
      </Card>
    );
  }

  if (context) {
    return (
      <BookingFlow
        api={api}
        walker={null}
        search={context}
        onDone={onBooked}
        onClose={() => {
          setContext(null);
          setOpen(false);
        }}
      />
    );
  }

  return (
    <Card>
      <Title>⚡ Hemen Gezdir</Title>
      <Muted>Buluşma noktası (harita seçimi sonraki aşamada gelecek)</Muted>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Enlem" value={lat} onChangeText={setLat} keyboardType="numbers-and-punctuation" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Boylam" value={lng} onChangeText={setLng} keyboardType="numbers-and-punctuation" />
        </View>
      </View>
      <Muted>Süre</Muted>
      <Segmented
        options={[
          { value: "30", label: "30 dk" },
          { value: "45", label: "45 dk" },
          { value: "60", label: "60 dk" },
        ]}
        value={duration}
        onChange={setDuration}
      />
      <ErrorText>{error}</ErrorText>
      <Button title="Devam" onPress={start} />
      <Button title="Vazgeç" variant="secondary" onPress={() => setOpen(false)} />
    </Card>
  );
}

function SearchSection({ api, onBooked }: { api: Api; onBooked: () => void }) {
  const [lat, setLat] = useState(SAMPLE_POINT.lat);
  const [lng, setLng] = useState(SAMPLE_POINT.lng);
  const [date, setDate] = useState(tomorrow());
  const [time, setTime] = useState("09:00");
  const [duration, setDuration] = useState<"30" | "45" | "60">("45");
  const [results, setResults] = useState<NearbyWalker[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [searched, setSearched] = useState<SearchContext | null>(null);
  const [selected, setSelected] = useState<NearbyWalker | null>(null);

  async function search() {
    const latN = parseDecimal(lat);
    const lngN = parseDecimal(lng);
    const start = localDateTimeToIso(date, time);
    if (latN === null || lngN === null) return setError("Konumu ondalık koordinat olarak girin.");
    if (!start) return setError("Tarihi YYYY-AA-GG, saati SS:DD biçiminde girin.");
    setBusy(true);
    setError(null);
    try {
      const ctx = { lat: latN, lng: lngN, start, durationMinutes: Number(duration) };
      const res = await api.nearby(ctx);
      setResults(res.walkers);
      setSearched(ctx);
      setSelected(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Title>Gezdirici bul</Title>
      <Muted>Buluşma noktası (harita seçimi sonraki aşamada gelecek)</Muted>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Enlem" value={lat} onChangeText={setLat} keyboardType="numbers-and-punctuation" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Boylam" value={lng} onChangeText={setLng} keyboardType="numbers-and-punctuation" />
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 3 }}>
          <Field label="Tarih (YYYY-AA-GG)" value={date} onChangeText={setDate} />
        </View>
        <View style={{ flex: 2 }}>
          <Field label="Saat" value={time} onChangeText={setTime} />
        </View>
      </View>
      <Muted>Süre</Muted>
      <Segmented
        options={[
          { value: "30", label: "30 dk" },
          { value: "45", label: "45 dk" },
          { value: "60", label: "60 dk" },
        ]}
        value={duration}
        onChange={setDuration}
      />
      <ErrorText>{error}</ErrorText>
      <Button title="Ara" onPress={search} busy={busy} />
      {results?.length === 0 && <Muted>Bu saat ve konum için uygun gezdirici bulunamadı.</Muted>}
      {selected && searched ? (
        <BookingFlow
          api={api}
          walker={selected}
          search={searched}
          onDone={onBooked}
          onClose={() => setSelected(null)}
        />
      ) : (
        results?.map((w) => (
          <View key={w.id} style={{ paddingVertical: 6, gap: 2 }}>
            <Text style={{ fontWeight: "600", fontSize: 16 }}>{w.displayName}</Text>
            <Muted>
              {formatTry(w.hourlyRateMinor)}/saat · yaklaşık {w.approxDistanceKm.toLocaleString("tr-TR")} km
            </Muted>
            <Text numberOfLines={2}>{w.bio}</Text>
            <Button title="Talep oluştur" variant="secondary" onPress={() => setSelected(w)} />
          </View>
        ))
      )}
    </Card>
  );
}
