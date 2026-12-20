import type { AuthResponse } from "@patiyol/contracts";
import * as SecureStore from "expo-secure-store";

const KEY = "patiyol.session";

// Oturum anahtarları cihazın güvenli deposunda (Keychain / Keystore) tutulur.
export async function readSession(): Promise<AuthResponse | null> {
  const raw = await SecureStore.getItemAsync(KEY);
  return raw ? (JSON.parse(raw) as AuthResponse) : null;
}

export async function writeSession(session: AuthResponse | null): Promise<void> {
  if (session) await SecureStore.setItemAsync(KEY, JSON.stringify(session));
  else await SecureStore.deleteItemAsync(KEY);
}
