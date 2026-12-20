import type { Dog, NearbyWalker, Quote } from "@patiyol/contracts";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { type Api, ApiRequestError } from "../api.ts";
import { Button, Card, ErrorText, Field, Muted, Segmented, Title } from "../components/ui.tsx";
import { describeFields, formatRange, formatTry, newIdempotencyKey } from "../lib/forms.ts";

export interface SearchContext {
  lat: number;
  lng: number;
  /** Hemen Gezdir'de null: başlangıcı sunucu belirler. */
  start: string | null;
  durationMinutes: number;
}

// Aşama 5'e kadar ödeme simüle edilir. Gerçek kart bilgisi istenmez.
const TEST_CARDS = [
  { value: "pm_test_ok", label: "Test kartı" },
  { value: "pm_test_declined", label: "Reddedilen kart" },
] as const;

/**
 * Teklif alır, sahibin onayıyla talep gönderir.
 * `walker` verilirse planlı talep, verilmezse Hemen Gezdir (yakındaki çevrimiçi adaylara davet).
 */
export function BookingFlow({
  api,
  walker,
  search,
  onDone,
  onClose,
}: {
  api: Api;
  walker: NearbyWalker | null;
  search: SearchContext;
  onDone: () => void;
  onClose: () => void;
}) {
  const [dogs, setDogs] = useState<Dog[] | null>(null);
  const [dogId, setDogId] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [card, setCard] = useState<(typeof TEST_CARDS)[number]["value"]>("pm_test_ok");
  // Aynı onayın tekrar denemesi aynı anahtarı kullanır; teklif veya kart değişince yenilenir.
  const [idemKey, setIdemKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);

  useEffect(() => {
    api
      .listDogs()
      .then(({ dogs }) => {
        setDogs(dogs);
        if (dogs.length === 1) setDogId(dogs[0]!.id);
      })
      .catch((err: Error) => setError(err.message));
  }, [api]);

  async function getQuote() {
    if (!dogId) return setError("Önce köpeğini seç");
    setBusy(true);
    setError(null);
    try {
      const common = {
        dogId,
        durationMinutes: search.durationMinutes,
        meetingPoint: { lat: search.lat, lng: search.lng },
        meetingAddress: address.trim(),
      };
      setQuote(
        await api.createQuote(
          walker && search.start
            ? { mode: "scheduled", walkerId: walker.id, start: search.start, ...common }
            : { mode: "instant", ...common },
        ),
      );
      setIdemKey(newIdempotencyKey());
    } catch (err) {
      const fields =
        err instanceof ApiRequestError ? describeFields(err.fields, { meetingAddress: "Adres" }) : null;
      setError(fields ?? (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!quote || !dogId) return;
    setBusy(true);
    setError(null);
    try {
      await api.createBooking({ mode: quote.mode, dogId, quoteId: quote.id, paymentMethodId: card }, idemKey);
      setCreated(true);
      onDone();
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 402) setIdemKey(newIdempotencyKey());
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <Card>
        <Title>Talep gönderildi</Title>
        <Muted>
          {walker
            ? `${walker.displayName} yanıt verene kadar tutar kartında bloke kalır. Reddedilir veya süre dolarsa blokaj kaldırılır.`
            : "Yakındaki çevrimiçi gezdiricilere davet gitti. İlk kabul eden atanır. Kimse kabul etmezse blokaj kaldırılır."}
        </Muted>
        <Button title="Tamam" onPress={onClose} />
      </Card>
    );
  }

  return (
    <Card>
      <Title>{walker ? `${walker.displayName} ile yürüyüş` : "Hemen Gezdir"}</Title>
      <Muted>
        {search.start
          ? formatRange(
              search.start,
              new Date(Date.parse(search.start) + search.durationMinutes * 60_000).toISOString(),
            )
          : `${search.durationMinutes} dakika · gezdirici yaklaşık 30 dakika içinde gelir`}
      </Muted>
      {dogs?.length === 0 && <ErrorText>Talep açmak için önce bir köpek ekle.</ErrorText>}
      {dogs && dogs.length > 1 && (
        <Segmented
          options={dogs.map((d) => ({ value: d.id, label: d.name }))}
          value={dogId ?? ""}
          onChange={(v) => {
            setDogId(v);
            setQuote(null);
          }}
        />
      )}
      <Field
        label="Teslim adresi (yalnız kabul eden gezdiriciye gösterilir)"
        value={address}
        onChangeText={(v) => {
          setAddress(v);
          setQuote(null);
        }}
      />
      {quote ? (
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 22, fontWeight: "700" }}>{formatTry(quote.price.amountMinor)}</Text>
          <Muted>
            {quote.durationMinutes} dakika · gezdirici payı {formatTry(quote.walkerAmountMinor)} · teklif{" "}
            {new Date(quote.expiresAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}
            'e kadar geçerli
          </Muted>
          {quote.mode === "instant" && (
            <Muted>
              Ortak saatlik ücret {formatTry(quote.hourlyRateMinor)} · şu anda {quote.candidateCount ?? 0}{" "}
              uygun gezdirici çevrimiçi
            </Muted>
          )}
          <Muted>Ödeme yöntemi (test ortamı)</Muted>
          <Segmented
            options={TEST_CARDS.map((c) => ({ value: c.value, label: c.label }))}
            value={card}
            onChange={(v) => {
              setCard(v);
              setIdemKey(newIdempotencyKey());
            }}
          />
          <ErrorText>{error}</ErrorText>
          <Button title="Onayla ve talebi gönder" onPress={confirm} busy={busy} />
        </View>
      ) : (
        <>
          <ErrorText>{error}</ErrorText>
          <Button
            title="Fiyat teklifi al"
            onPress={getQuote}
            busy={busy}
            disabled={!dogId || address.trim().length < 5}
          />
        </>
      )}
      <Button title="Vazgeç" variant="secondary" onPress={onClose} />
    </Card>
  );
}
