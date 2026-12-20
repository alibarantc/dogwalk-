import type { AuthResponse } from "@patiyol/contracts";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { createApi } from "./src/api.ts";
import { colors, Segmented } from "./src/components/ui.tsx";
import { registerForPush, unregisterPush } from "./src/push.ts";
import { AuthScreen } from "./src/screens/AuthScreen.tsx";
import { OwnerHome } from "./src/screens/OwnerHome.tsx";
import { WalkerHome } from "./src/screens/WalkerHome.tsx";
import { readSession, writeSession } from "./src/session.ts";

// Android emülatöründe bilgisayardaki API için http://10.0.2.2:3000 kullanılır.
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000";

type Mode = "owner" | "walker";

export default function App() {
  const [session, setSession] = useState<AuthResponse | null | undefined>(undefined);
  const [mode, setMode] = useState<Mode>("owner");
  const sessionRef = useRef<AuthResponse | null>(null);
  const pushTokenRef = useRef<string | null>(null);

  const api = useMemo(
    () =>
      createApi(API_URL, {
        get: () => sessionRef.current,
        set: (s) => {
          sessionRef.current = s;
          setSession(s);
          void writeSession(s);
        },
      }),
    [],
  );

  useEffect(() => {
    readSession()
      .then((s) => {
        sessionRef.current = s;
        setSession(s);
      })
      .catch(() => setSession(null));
  }, []);

  // Oturum açıldığında cihazın bildirim anahtarı kaydedilir.
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    void registerForPush(api).then((t) => {
      pushTokenRef.current = t;
    });
  }, [api, userId]);

  const signIn = (s: AuthResponse) => {
    sessionRef.current = s;
    setSession(s);
    void writeSession(s);
  };

  const signOut = () => {
    void unregisterPush(api, pushTokenRef.current);
    pushTokenRef.current = null;
    sessionRef.current = null;
    setSession(null);
    setMode("owner");
    void writeSession(null);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      {session === undefined ? (
        <ActivityIndicator style={{ marginTop: 80 }} color={colors.brand} />
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {session ? (
            <>
              <View style={styles.header}>
                <Text style={styles.hello}>Merhaba, {session.user.displayName}</Text>
                <Pressable accessibilityRole="button" onPress={signOut}>
                  <Text style={styles.link}>Çıkış</Text>
                </Pressable>
              </View>
              {/* Aynı hesap iki modu kullanır. Sunucu her işlemde yetkiyi ayrıca denetler. */}
              <Segmented
                options={[
                  { value: "owner", label: "Köpek sahibi" },
                  { value: "walker", label: "Gezdirici" },
                ]}
                value={mode}
                onChange={setMode}
              />
              <View style={{ height: 12 }} />
              {mode === "owner" ? <OwnerHome api={api} /> : <WalkerHome api={api} />}
            </>
          ) : (
            <AuthScreen api={api} onSignedIn={signIn} />
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingTop: 48 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  hello: { fontSize: 20, fontWeight: "600", color: colors.text },
  link: { color: colors.brand, fontSize: 16 },
});
