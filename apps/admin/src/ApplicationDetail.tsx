import type { AdminApplication, ApplicationDecision } from "@pawwalk/contracts";
import { type FormEvent, useState } from "react";
import { api } from "./api.ts";
import { formatDate, formatTry, STATUS_LABEL, weekdayLabel } from "./format.ts";

/** Her durumda verilebilecek kararlar. Sunucu aynı kuralı ayrıca uygular. */
export const ACTIONS: Record<AdminApplication["status"], { decision: ApplicationDecision; label: string }[]> =
  {
    pending: [
      { decision: "approve", label: "Onayla" },
      { decision: "reject", label: "Reddet" },
    ],
    approved: [{ decision: "suspend", label: "Askıya al" }],
    suspended: [{ decision: "approve", label: "Askıyı kaldır" }],
    rejected: [],
  };

export function ApplicationDetail({
  application: a,
  onDecided,
}: {
  application: AdminApplication;
  onDecided: (updated: AdminApplication) => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<ApplicationDecision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const actions = ACTIONS[a.status];

  async function decide(e: FormEvent, decision: ApplicationDecision) {
    e.preventDefault();
    setBusy(decision);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.decide(a.id, decision, reason.trim());
      setReason("");
      setNotice(`Karar kaydedildi: ${STATUS_LABEL[updated.status]}`);
      onDecided(updated);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <article>
      <header className="detail-head">
        <h2>{a.applicant.displayName}</h2>
        <span className={`badge ${a.status}`}>{STATUS_LABEL[a.status]}</span>
      </header>
      <p className="muted">{a.applicant.email}</p>

      <dl className="facts">
        <dt>Saatlik ücret</dt>
        <dd>{formatTry(a.hourlyRateMinor)}</dd>
        <dt>Hizmet alanı</dt>
        <dd>
          {a.serviceCenter.lat.toFixed(4)}, {a.serviceCenter.lng.toFixed(4)} · {a.serviceRadiusKm} km yarıçap
        </dd>
        <dt>Saat dilimi</dt>
        <dd>{a.timezone}</dd>
        <dt>Başvuru</dt>
        <dd>{formatDate(a.submittedAt)}</dd>
      </dl>

      <h3>Tanıtım</h3>
      <p className="prose">{a.bio}</p>
      {a.experience && (
        <>
          <h3>Deneyim</h3>
          <p className="prose">{a.experience}</p>
        </>
      )}

      <h3>Haftalık müsaitlik</h3>
      {a.availability.length === 0 ? (
        <p className="muted">Takvim tanımlanmamış. Onaylansa da aramada görünmez.</p>
      ) : (
        <ul className="slots">
          {a.availability.map((s) => (
            <li key={`${s.weekday}-${s.start}`}>
              {weekdayLabel(s.weekday)} {s.start}–{s.end}
            </li>
          ))}
        </ul>
      )}

      {actions.length > 0 && (
        <form className="decision" onSubmit={(e) => decide(e, actions[0]!.decision)}>
          <h3>Karar</h3>
          <label>
            Gerekçe (başvurana ve kayda yazılır)
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              minLength={3}
              required
            />
          </label>
          <div className="actions">
            {actions.map((act) => (
              <button
                key={act.decision}
                type="button"
                className={act.decision === "approve" ? "primary" : "danger"}
                disabled={busy !== null || reason.trim().length < 3}
                onClick={(e) => decide(e, act.decision)}
              >
                {busy === act.decision ? "Kaydediliyor…" : act.label}
              </button>
            ))}
          </div>
        </form>
      )}
      {notice && <p className="notice">{notice}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <h3>Karar geçmişi</h3>
      <ol className="history">
        {a.decisions.map((d) => (
          <li key={`${d.decidedAt}-${d.toStatus}`}>
            <strong>{STATUS_LABEL[d.toStatus]}</strong> · {formatDate(d.decidedAt)}
            {d.decidedBy && <> · {d.decidedBy}</>}
            <div className="muted">{d.reason}</div>
          </li>
        ))}
      </ol>
    </article>
  );
}
