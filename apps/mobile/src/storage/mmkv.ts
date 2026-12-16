import { createMMKV } from "react-native-mmkv";
import { getLocales } from "expo-localization";
import { LANG_KEY, type LangStore } from "@spor-defteri/core/i18n";
import type { KeyValueStore } from "@spor-defteri/core/storage";
import type { ThemeMode } from "../theme";

const THEME_KEY = "sporDefteri.theme";
const REST_TIMER_KEY = "sporDefteri.restTimer";

export interface SavedRestTimer {
  endMs: number;
  durationSec: number;
  notifId: string | null;
}

export const mmkv = createMMKV({ id: "spor-defteri-main" });

export const mmkvStore: KeyValueStore = {
  get(key: string): string | null {
    return mmkv.getString(key) ?? null;
  },
  set(key: string, value: string): void {
    mmkv.set(key, value);
  },
  remove(key: string): void {
    mmkv.remove(key);
  },
};

export const mmkvLangStore: LangStore = {
  get(): string | null {
    return mmkv.getString(LANG_KEY) ?? null;
  },
  set(val: string): void {
    mmkv.set(LANG_KEY, val);
  },
};

export function getSystemLang(): string {
  try {
    return getLocales()[0]?.languageCode ?? "tr";
  } catch {
    return "tr";
  }
}

export function getThemePref(): ThemeMode {
  const raw = mmkv.getString(THEME_KEY);
  if (raw === "dark" || raw === "light" || raw === "system") return raw;
  return "system";
}

export function setThemePref(mode: ThemeMode): void {
  mmkv.set(THEME_KEY, mode);
}

export function getSavedRestTimer(): SavedRestTimer | null {
  const raw = mmkv.getString(REST_TIMER_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedRestTimer>;
    if (
      typeof parsed.endMs === "number" &&
      Number.isFinite(parsed.endMs) &&
      typeof parsed.durationSec === "number" &&
      Number.isFinite(parsed.durationSec)
    ) {
      return {
        endMs: parsed.endMs,
        durationSec: parsed.durationSec,
        notifId: typeof parsed.notifId === "string" ? parsed.notifId : null,
      };
    }
  } catch {
    // Bozuk veri varsa yok say
  }
  return null;
}

export function saveRestTimer(timer: SavedRestTimer): void {
  mmkv.set(REST_TIMER_KEY, JSON.stringify(timer));
}

export function clearRestTimer(): void {
  mmkv.remove(REST_TIMER_KEY);
}
