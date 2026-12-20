import { type AuthResponse, BRAND } from "@pawwalk/contracts";
import { useState } from "react";
import { ApplicationsPage } from "./ApplicationsPage.tsx";
import { loadSession, saveSession } from "./api.ts";
import { LoginPage } from "./LoginPage.tsx";

export function App() {
  const [session, setSession] = useState<AuthResponse | null>(() => loadSession());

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
      <ApplicationsPage onSessionLost={() => setSession(null)} />
    </div>
  );
}
