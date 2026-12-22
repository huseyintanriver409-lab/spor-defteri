import { t, lang as currentLang, onLangChange } from "@spor-defteri/core/i18n";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as Haptics from "expo-haptics";

export const REST_CHANNEL_ID = "rest-timer";

let channelReady = false;
let channelLang: string | null = null;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensureRestNotificationChannel(): Promise<void> {
  const lang = currentLang();
  if (Platform.OS !== "android" || (channelReady && channelLang === lang)) return;
  try {
    // Ayni kanal kimligiyle yeniden cagrilir; dil degisince ad guncellenir.
    await Notifications.setNotificationChannelAsync(REST_CHANNEL_ID, {
      name: t("mobile.rest_channel"),
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
      enableVibrate: true,
    });
    channelReady = true;
    channelLang = lang;
  } catch {
    // Kanal oluşturulamazsa sessizce geç
  }
}

onLangChange(() => {
  channelReady = false;
  void ensureRestNotificationChannel();
});

export async function ensureNotificationPermission(): Promise<{
  granted: boolean;
  canAskAgain: boolean;
}> {
  await ensureRestNotificationChannel();
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) {
      return { granted: true, canAskAgain: current.canAskAgain };
    }
    if (!current.canAskAgain) {
      return { granted: false, canAskAgain: false };
    }
    const requested = await Notifications.requestPermissionsAsync();
    return { granted: requested.granted, canAskAgain: requested.canAskAgain };
  } catch {
    return { granted: false, canAskAgain: false };
  }
}

export async function scheduleRestDoneNotification(
  seconds: number,
  title: string,
  body: string,
): Promise<string | null> {
  const sec = Math.max(1, Math.round(seconds));
  try {
    await ensureRestNotificationChannel();
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return null;

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: sec,
        repeats: false,
        ...(Platform.OS === "android" ? { channelId: REST_CHANNEL_ID } : {}),
      },
    });
    return id;
  } catch {
    return null;
  }
}

export async function cancelRestNotification(notifId: string | null): Promise<void> {
  if (!notifId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notifId);
  } catch {
    // Zaten iptal edilmiş veya tetiklenmiş olabilir
  }
}

export type HapticKind = "set" | "restDone" | "finish";

export function triggerHaptic(kind: HapticKind, enabled: boolean): void {
  if (!enabled) return;
  try {
    if (kind === "set") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    } else if (kind === "restDone") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else if (kind === "finish") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
  } catch {
    // Cihaz desteklemiyorsa yok say
  }
}
