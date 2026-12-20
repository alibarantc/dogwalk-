import { type AuthResponse, BRAND } from "@patiyol/contracts";
import { useCallback, useEffect, useState } from "react";
import { ApplicationsPage } from "./ApplicationsPage.tsx";
import { api, loadSession, saveSession } from "./api.ts";
import { CasesPage } from "./CasesPage.tsx";
import { LoginPage } from "./LoginPage.tsx";

export function App() {
  const [session, setSession] = useState<AuthResponse | null>(() => loadSession());
  const [page, setPage] = useState<"applications" | "cases">("applications");
  const [openCases, setOpenCases] = useState(0);
  const lost = useCallback(() => setSession(null), []);

  // Açık SOS ve olay sayısı her sayfada görünür, böylece başvuru incelerken kaçırılmaz.
  useEffect(() => {
    if (!session) return;
    const poll = () =>
      api
        .listCases("active")
        .then(({ cases }) => setOpenCases(cases.filter((c) => c.status === "open").length))
        .catch(() => {});
    void poll();
    const t = setInterval(poll, 15_000);
    return () => clearInterval(t);
  }, [session]);

  if (!session) {
    return (
      <LoginPage
        onLogin={(s) => {
          saveSession(s);
          setSession(s);
        }}
      />
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <strong>
          {BRAND.emoji} {BRAND.name} · Yönetim
        </strong>
        <nav aria-label="Sayfalar">
          <button
            type="button"
            className={page === "applications" ? "nav-tab active" : "nav-tab"}
            onClick={() => setPage("applications")}
          >
            Başvurular
          </button>
          <button
            type="button"
            className={page === "cases" ? "nav-tab active" : "nav-tab"}
            onClick={() => setPage("cases")}
          >
            SOS ve olaylar
            {openCases > 0 && <span className="count">{openCases}</span>}
          </button>
        </nav>
        <span className="spacer" />
        <span className="muted">{session.user.displayName}</span>
        <button
          type="button"
          className="link"
          onClick={() => {
            saveSession(null);
            setSession(null);
          }}
        >
          Çıkış
        </button>
      </header>
      {page === "applications" ? (
        <ApplicationsPage onSessionLost={lost} />
      ) : (
        <CasesPage onSessionLost={lost} onCount={setOpenCases} />
      )}
    </div>
  );
}
