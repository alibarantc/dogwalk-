import type { AuthResponse } from "@patiyol/contracts";
import { BRAND } from "@patiyol/contracts/brand";
import { useState } from "react";
import { type Api, ApiRequestError } from "../api.ts";
import { Button, Card, ErrorText, Field, Muted, Segmented, Title } from "../components/ui.tsx";
import { describeFields } from "../lib/forms.ts";

const LABELS = { email: "E-posta", password: "Şifre", displayName: "Ad" };

export function AuthScreen({ api, onSignedIn }: { api: Api; onSignedIn: (s: AuthResponse) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const session =
        mode === "login"
          ? await api.login(email.trim(), password)
          : await api.register(email.trim(), password, displayName.trim());
      onSignedIn(session);
    } catch (err) {
      const fields = err instanceof ApiRequestError ? describeFields(err.fields, LABELS) : null;
      setError(fields ?? (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Title>
        {BRAND.emoji} {BRAND.name}
      </Title>
      <Muted>Köpeğin için yakındaki onaylı gezdiricileri bul veya gezdirici olarak başvur.</Muted>
      <Segmented
        options={[
          { value: "login", label: "Giriş" },
          { value: "register", label: "Kayıt ol" },
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === "register" && (
        <Field label="Ad" value={displayName} onChangeText={setDisplayName} autoComplete="name" />
      )}
      <Field
        label="E-posta"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
      />
      <Field
        label={mode === "register" ? "Şifre (en az 10 karakter)" : "Şifre"}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete={mode === "register" ? "new-password" : "current-password"}
      />
      <ErrorText>{error}</ErrorText>
      <Button title={mode === "login" ? "Giriş yap" : "Hesap oluştur"} onPress={submit} busy={busy} />
    </Card>
  );
}
