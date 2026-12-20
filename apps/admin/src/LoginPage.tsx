import { type AuthResponse, BRAND } from "@pawwalk/contracts";
import { type FormEvent, useState } from "react";
import { api } from "./api.ts";

export function LoginPage({ onLogin }: { onLogin: (s: AuthResponse) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await api.login(email, password);
      // Düğmeyi gizlemek yeterli değil, sunucu da her istekte yönetici rolünü denetler.
      if (!session.user.roles.includes("admin")) {
        setError("Bu hesabın yönetim paneline erişim yetkisi yok.");
        return;
      }
      onLogin(session);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form onSubmit={submit} className="card">
        <h1>
          {BRAND.emoji} {BRAND.name} Yönetim
        </h1>
        <label>
          E-posta
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          Şifre
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {busy ? "Giriş yapılıyor…" : "Giriş yap"}
        </button>
      </form>
    </main>
  );
}
