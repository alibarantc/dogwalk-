import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { Api } from "./api.ts";

// Uygulama açıkken gelen bildirim de gösterilir.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/**
 * Bildirim izni ister ve cihaz anahtarını sunucuya kaydeder. İzin verilmezse veya anahtar
 * alınamazsa (örneğin Expo proje kimliği tanımlı değilse) sessizce vazgeçer, uygulama
 * listeleri açıkken yenilemeye devam eder.
 */
export async function registerForPush(api: Api): Promise<string | null> {
  try {
    if (Platform.OS === "web") return null;
    const current = await Notifications.getPermissionsAsync();
    const granted = current.granted || (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return null;
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Yürüyüşler",
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await api.registerPushToken(token, Platform.OS === "ios" ? "ios" : "android");
    return token;
  } catch {
    return null;
  }
}

export async function unregisterPush(api: Api, token: string | null) {
  if (!token) return;
  await api.unregisterPushToken(token).catch(() => {});
}
