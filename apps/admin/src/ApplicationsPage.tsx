import type { AdminApplication, WalkerStatus } from "@pawwalk/contracts";
import { useCallback, useEffect, useState } from "react";
import { ApplicationDetail } from "./ApplicationDetail.tsx";
import { ApiRequestError, api } from "./api.ts";
import { formatDate, formatTry, STATUS_LABEL } from "./format.ts";

const FILTERS: { value: WalkerStatus | undefined; label: string }[] = [
  { value: "pending", label: "Onay bekleyen" },
  { value: "approved", label: "Onaylı" },
  { value: "suspended", label: "Askıda" },
  { value: "rejected", label: "Reddedilen" },
  { value: undefined, label: "Tümü" },
];

export function ApplicationsPage({ onSessionLost }: { onSessionLost: () => void }) {
  const [filter, setFilter] = useState<WalkerStatus | undefined>("pending");
  const [items, setItems] = useState<AdminApplication[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { applications } = await api.listApplications(filter);
      setItems(applications);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) onSessionLost();
      else setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [filter, onSessionLost]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = items.find((a) => a.id === selectedId) ?? null;

  return (
    <main className="layout">
      <section className="list">
        <nav className="tabs" aria-label="Durum filtresi">
          {FILTERS.map((f) => (
            <button
              type="button"
              key={f.label}
              className={f.value === filter ? "tab active" : "tab"}
              onClick={() => {
                setFilter(f.value);
                setSelectedId(null);
              }}
            >
              {f.label}
            </button>
          ))}
        </nav>
        {loading && <p className="muted">Yükleniyor…</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!loading && !error && items.length === 0 && <p className="muted">Bu durumda başvuru yok.</p>}
        <ul>
          {items.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                className={a.id === selectedId ? "row selected" : "row"}
                onClick={() => setSelectedId(a.id)}
              >
                <span className="row-title">{a.applicant.displayName}</span>
                <span className={`badge ${a.status}`}>{STATUS_LABEL[a.status]}</span>
                <span className="muted small">
                  {formatTry(a.hourlyRateMinor)}/saat · {a.serviceRadiusKm} km · {formatDate(a.submittedAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="detail">
        {selected ? (
          <ApplicationDetail
            key={selected.id}
            application={selected}
            onDecided={(updated) => {
              setItems((prev) =>
                filter && updated.status !== filter
                  ? prev.filter((a) => a.id !== updated.id)
                  : prev.map((a) => (a.id === updated.id ? updated : a)),
              );
              if (filter && updated.status !== filter) setSelectedId(null);
            }}
          />
        ) : (
          <p className="muted">İncelemek için soldan bir başvuru seçin.</p>
        )}
      </section>
    </main>
  );
}
