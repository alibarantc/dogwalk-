import type { AdminCase, InterruptReason } from "@patiyol/contracts";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ApiRequestError, api } from "./api.ts";
import {
  BOOKING_STATUS_LABEL,
  CASE_KIND_LABEL,
  CASE_STATUS_LABEL,
  formatDate,
  locationAge,
  REPORTER_LABEL,
} from "./format.ts";

const REFRESH_MS = 15_000;

/** SOS ve olay kuyruğu. Açık SOS kayıtları en üstte gelir, liste düzenli yenilenir. */
export function CasesPage({
  onSessionLost,
  onCount,
}: {
  onSessionLost: () => void;
  onCount?: (open: number) => void;
}) {
  const [filter, setFilter] = useState<"active" | "resolved">("active");
  const [items, setItems] = useState<AdminCase[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { cases } = await api.listCases(filter);
      setItems(cases);
      setError(null);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) onSessionLost();
      else setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [filter, onSessionLost]);

  useEffect(() => {
    setLoading(true);
    void load();
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  // Üstlenilen kayıt açık sayısından düşer, üst bardaki sayı hemen güncellenir.
  useEffect(() => {
    if (filter === "active" && !loading) onCount?.(items.filter((c) => c.status === "open").length);
  }, [items, filter, loading, onCount]);

  const selected = items.find((c) => c.id === selectedId) ?? null;

  return (
    <main className="layout">
      <section className="list">
        <nav className="tabs" aria-label="Kayıt filtresi">
          {(
            [
              ["active", "Açık ve üstlenilen"],
              ["resolved", "Çözülen"],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={value === filter ? "tab active" : "tab"}
              onClick={() => {
                setFilter(value);
                setSelectedId(null);
              }}
            >
              {label}
            </button>
          ))}
        </nav>
        {loading && <p className="muted">Yükleniyor…</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!loading && !error && items.length === 0 && <p className="muted">Bu durumda kayıt yok.</p>}
        <ul>
          {items.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className={c.id === selectedId ? "row selected" : "row"}
                onClick={() => setSelectedId(c.id)}
              >
                <span className="row-title">
                  {c.kind === "sos" ? "🚨 " : ""}
                  {CASE_KIND_LABEL[c.kind]} #{c.number} · {c.booking.dogName}
                </span>
                <span className={`badge case-${c.status}`}>{CASE_STATUS_LABEL[c.status]}</span>
                <span className="muted small">
                  {REPORTER_LABEL[c.reporter.role]} · {formatDate(c.createdAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="detail">
        {selected ? (
          <CaseDetail
            key={selected.id}
            item={selected}
            onChanged={(updated) => setItems((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))}
            onReload={load}
          />
        ) : (
          <p className="muted">İncelemek için soldan bir kayıt seçin.</p>
        )}
      </section>
    </main>
  );
}

const osm = (p: { lat: number; lng: number }) =>
  `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}`;

export function CaseDetail({
  item: c,
  onChanged,
  onReload,
}: {
  item: AdminCase;
  onChanged: (c: AdminCase) => void;
  onReload: () => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState<InterruptReason>("other");
  const [interruptNote, setInterruptNote] = useState("");

  async function run(name: string, fn: () => Promise<void>) {
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const resolve = (e: FormEvent) => {
    e.preventDefault();
    void run("resolve", async () => {
      onChanged(await api.caseAction(c.id, { action: "resolve", note: note.trim() }));
      setNote("");
    });
  };

  return (
    <article>
      <header className="detail-head">
        <h2>
          {CASE_KIND_LABEL[c.kind]} #{c.number}
        </h2>
        <span className={`badge case-${c.status}`}>{CASE_STATUS_LABEL[c.status]}</span>
      </header>
      <dl className="facts">
        <dt>Bildiren</dt>
        <dd>
          {c.reporter.displayName} ({REPORTER_LABEL[c.reporter.role]})
        </dd>
        <dt>Açılış</dt>
        <dd>{formatDate(c.createdAt)}</dd>
        <dt>Yürüyüş</dt>
        <dd>
          {c.booking.dogName} · {BOOKING_STATUS_LABEL[c.booking.status] ?? c.booking.status} ·{" "}
          {formatDate(c.booking.start)}
        </dd>
        <dt>Taraflar</dt>
        <dd>
          Sahip {c.booking.ownerName}
          {c.booking.walkerName ? ` · Gezdirici ${c.booking.walkerName}` : ""}
        </dd>
        <dt>Bildirilen konum</dt>
        <dd>
          {c.location && c.locationRecordedAt ? (
            <>
              <a href={osm(c.location)} target="_blank" rel="noreferrer">
                {c.location.lat.toFixed(5)}, {c.location.lng.toFixed(5)}
              </a>{" "}
              · ölçüm {formatDate(c.locationRecordedAt)} ({locationAge(c.locationRecordedAt)})
            </>
          ) : (
            "Yok"
          )}
        </dd>
        <dt>Yürüyüşün son konumu</dt>
        <dd>
          {c.booking.lastLocation && c.booking.lastLocationAt ? (
            <>
              <a href={osm(c.booking.lastLocation)} target="_blank" rel="noreferrer">
                {c.booking.lastLocation.lat.toFixed(5)}, {c.booking.lastLocation.lng.toFixed(5)}
              </a>{" "}
              · ölçüm {formatDate(c.booking.lastLocationAt)} ({locationAge(c.booking.lastLocationAt)})
            </>
          ) : (
            "Konum gelmedi"
          )}
        </dd>
        {c.assignee && (
          <>
            <dt>Sorumlu</dt>
            <dd>{c.assignee.displayName}</dd>
          </>
        )}
      </dl>
      {c.description && (
        <>
          <h3>Açıklama</h3>
          <p className="prose">{c.description}</p>
        </>
      )}
      {c.resolution && (
        <>
          <h3>{c.status === "resolved" ? "Çözüm" : "Not"}</h3>
          <p className="prose">{c.resolution}</p>
        </>
      )}

      {c.status === "open" && (
        <button
          type="button"
          className="primary"
          disabled={busy !== null}
          onClick={() =>
            void run("ack", async () => {
              onChanged(await api.caseAction(c.id, { action: "acknowledge" }));
            })
          }
        >
          {busy === "ack" ? "Kaydediliyor…" : "Üstlen"}
        </button>
      )}
      {c.status !== "resolved" && (
        <form className="decision" onSubmit={resolve}>
          <label htmlFor="resolution">Çözüm notu</label>
          <textarea
            id="resolution"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Kiminle görüşüldü, ne yapıldı?"
            rows={3}
          />
          <button type="submit" disabled={busy !== null || note.trim().length < 3}>
            {busy === "resolve" ? "Kaydediliyor…" : "Çözüldü olarak kapat"}
          </button>
        </form>
      )}
      {c.booking.status === "InProgress" && c.status !== "resolved" && (
        <form
          className="decision"
          onSubmit={(e) => {
            e.preventDefault();
            void run("interrupt", async () => {
              await api.interruptWalk(c.bookingId, { reason, note: interruptNote.trim() });
              setInterruptNote("");
              await onReload();
            });
          }}
        >
          <h3>Yürüyüşü sonlandır</h3>
          <p className="muted small">Konum yayını durur ve ayrı bir olay kaydı açılır. Geri alınamaz.</p>
          <label htmlFor="interrupt-reason">Gerekçe</label>
          <select
            id="interrupt-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value as InterruptReason)}
          >
            <option value="dog_escaped">Köpek kaçtı</option>
            <option value="dog_injured">Köpek yaralandı</option>
            <option value="walker_emergency">Gezdiricinin acil durumu</option>
            <option value="other">Diğer</option>
          </select>
          <label htmlFor="interrupt-note">Açıklama</label>
          <textarea
            id="interrupt-note"
            value={interruptNote}
            onChange={(e) => setInterruptNote(e.target.value)}
            rows={2}
          />
          <button type="submit" disabled={busy !== null || interruptNote.trim().length < 3}>
            {busy === "interrupt" ? "Kaydediliyor…" : "Sonlandır"}
          </button>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}
