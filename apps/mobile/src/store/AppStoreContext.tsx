import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Appearance, AppState, useColorScheme, type AppStateStatus } from "react-native";
import {
  getLangPref,
  lang as currentLang,
  onLangChange,
  setLangPref as setCoreLangPref,
  setLangStore,
  setSystemLangProvider,
  t,
  type Lang,
  type LangPref,
} from "@spor-defteri/core/i18n";
import {
  DEFAULTS,
  type Stamped,
  type State,
} from "@spor-defteri/core/schema";
import { cloneForReact } from "./cloneForReact";
import { createStatePersistence } from "./persistence";
import type { StoreBridge } from "../cloud/engine";
import { getPalette, type Palette, type ThemeMode } from "../theme";
import {
  clearRestTimer,
  getSavedRestTimer,
  getSystemLang,
  getThemePref,
  mmkvLangStore,
  mmkvStore,
  saveRestTimer,
  setThemePref,
} from "../storage/mmkv";
import {
  cancelRestNotification,
  scheduleRestDoneNotification,
  triggerHaptic,
} from "../notifications/restTimer";
import {
  addExerciseToLive,
  addManualSet,
  applyStaleCheck,
  buildBackupPayload,
  completeLiveSet,
  deleteEntrySet,
  deleteSessionDuration,
  finishLiveSession,
  startLiveSession,
  updateSessionDuration,
  type BackupImportResult,
  type BackupPayload,
  type CompleteLiveSetResult,
  type FinishLiveResult,
  type LiveSession,
  type LiveSetInput,
  type ManualSetInput,
  type StaleCheckResult,
} from "./f1Actions";
import {
  applyPreset,
  copyProgram,
  deleteProgram,
  restoreProgram,
  saveProgram,
  type ApplyPresetResult,
  type DeletedProgram,
  type SaveProgramInput,
  type SaveProgramResult,
} from "./programActions";

// Dil adaptörlerini modül yüklenirken bağla
setLangStore(mmkvLangStore);
setSystemLangProvider(getSystemLang);

export interface AppStoreValue {
  ready: boolean;
  state: State;
  lang: Lang;
  langPref: LangPref;
  setLangPref: (pref: LangPref) => void;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  palette: Palette;

  // Dinlenme sayacı aksiyonları (tEnd bazlı)
  startRest: (seconds: number) => void;
  stopRest: () => void;
  adjustRest: (deltaSec: number) => void;

  // F1 State aksiyonları
  addManualSet: (input: ManualSetInput) => void;
  deleteEntrySet: (entryId: string, setIndex: number) => boolean;
  startLiveSession: (progId: string | null) => LiveSession;
  addExerciseToLive: (ex: string, targetSets?: number) => number | null;
  completeLiveSet: (input: LiveSetInput) => CompleteLiveSetResult;
  finishLiveSession: () => FinishLiveResult;
  checkStaleLive: () => StaleCheckResult;
  updateSessionDuration: (sessionId: string, minutes: number) => boolean;
  deleteSessionDuration: (sessionId: string) => boolean;
  exportBackup: () => BackupPayload;
  importBackup: (rawJson: string, mode: "merge" | "replace") => BackupImportResult;
  updateState: (mutator: (draft: State) => void) => void;

  // Program aksiyonları
  saveProgram: (input: SaveProgramInput) => SaveProgramResult;
  copyProgram: (id: string) => Stamped | null;
  deleteProgram: (id: string) => DeletedProgram | null;
  restoreProgram: (deleted: DeletedProgram) => boolean;
  applyPreset: (presetId: string, days: number, placeInPlan: boolean) => ApplyPresetResult | null;
}

export interface RestValue {
  restRemainingSec: number;
  restDurationSec: number;
  startRest: (seconds: number) => void;
  stopRest: () => void;
  adjustRest: (deltaSec: number) => void;
}

const AppStoreContext = createContext<AppStoreValue | null>(null);
const PaletteContext = createContext<Palette | null>(null);
const RestContext = createContext<RestValue | null>(null);
const StoreBridgeContext = createContext<StoreBridge | null>(null);

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [ready, setReady] = useState(false);
  const [appState, setAppState] = useState<State>(() => DEFAULTS());
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => getThemePref());
  const [activeLang, setActiveLang] = useState<Lang>(() => currentLang());
  const [langPrefState, setLangPrefState] = useState<LangPref>(() => getLangPref());

  // Dinlenme sayacı state'i
  const [restEndMs, setRestEndMs] = useState<number | null>(null);
  const [restDurationSec, setRestDurationSec] = useState<number>(0);
  const [restRemainingSec, setRestRemainingSec] = useState<number>(0);
  const restNotifIdRef = useRef<string | null>(null);
  const restEndMsRef = useRef<number | null>(null);
  const restDurationRef = useRef<number>(0);

  // Kayıt zinciri React dışında (persistence.ts): senkron motoru da aynı zinciri kullanır
  const [persistence] = useState(() =>
    createStatePersistence(mmkvStore, appState, next => setAppState(cloneForReact(next))));
  const stateRef = useMemo(() => ({
    get current() { return persistence.getState(); },
  }), [persistence]);

  const persistState = useCallback((next: State) => {
    // MMKV yazma hatası zinciri kırmaz; hata motorun flush/commit'inde görünür
    void persistence.persist(next);
  }, [persistence]);

  // Açılışta MMKV'den yükle + kayıtlı dinlenme sayacını geri yükle
  useEffect(() => {
    let mounted = true;
    persistence.load()
      .then(state => {
        if (!mounted) return;
        const stale = applyStaleCheck(state, Date.now());
        if (stale.resolved) {
          const oldRest = getSavedRestTimer();
          if (oldRest?.notifId) {
            void cancelRestNotification(oldRest.notifId);
          }
          clearRestTimer();
          persistState(state);
        } else {
          setAppState(cloneForReact(state));
        }

        const savedRest = stale.resolved ? null : getSavedRestTimer();
        if (savedRest) {
          const left = Math.ceil((savedRest.endMs - Date.now()) / 1000);
          if (left > 0) {
            restEndMsRef.current = savedRest.endMs;
            restDurationRef.current = savedRest.durationSec;
            restNotifIdRef.current = savedRest.notifId;
            setRestEndMs(savedRest.endMs);
            setRestDurationSec(savedRest.durationSec);
            setRestRemainingSec(left);
          } else {
            clearRestTimer();
          }
        }
        setReady(true);
      })
      .catch(() => {
        if (mounted) setReady(true);
      });

    const unsubLang = onLangChange(next => {
      setActiveLang(next);
    });

    return () => {
      mounted = false;
      unsubLang();
    };
  }, [persistence, persistState]);

  const stopRest = useCallback(() => {
    const prevId = restNotifIdRef.current;
    restNotifIdRef.current = null;
    restEndMsRef.current = null;
    restDurationRef.current = 0;
    setRestEndMs(null);
    setRestDurationSec(0);
    setRestRemainingSec(0);
    clearRestTimer();
    void cancelRestNotification(prevId);
  }, []);

  const startRest = useCallback((seconds: number) => {
    const sec = Math.max(1, Math.round(seconds));
    const endMs = Date.now() + sec * 1000;
    const prevId = restNotifIdRef.current;
    restNotifIdRef.current = null;
    restEndMsRef.current = endMs;
    restDurationRef.current = sec;
    setRestEndMs(endMs);
    setRestDurationSec(sec);
    setRestRemainingSec(sec);
    saveRestTimer({ endMs, durationSec: sec, notifId: null });

    void cancelRestNotification(prevId).then(async () => {
      const notifId = await scheduleRestDoneNotification(
        sec,
        t("live.rest_done_title"),
        t("live.rest_done_body"),
      );
      if (restEndMsRef.current === endMs) {
        restNotifIdRef.current = notifId;
        saveRestTimer({ endMs, durationSec: sec, notifId });
      } else if (notifId) {
        void cancelRestNotification(notifId);
      }
    });
  }, []);

  const adjustRest = useCallback(
    (deltaSec: number) => {
      const currentEnd = restEndMsRef.current;
      if (currentEnd == null) return;
      const nextEnd = currentEnd + Math.round(deltaSec) * 1000;
      const remaining = Math.ceil((nextEnd - Date.now()) / 1000);
      if (remaining <= 0) {
        stopRest();
        return;
      }
      const nextDur = Math.max(restDurationRef.current, remaining);
      const prevId = restNotifIdRef.current;
      restNotifIdRef.current = null;
      restEndMsRef.current = nextEnd;
      restDurationRef.current = nextDur;
      setRestEndMs(nextEnd);
      setRestDurationSec(nextDur);
      setRestRemainingSec(remaining);
      saveRestTimer({ endMs: nextEnd, durationSec: nextDur, notifId: null });

      void cancelRestNotification(prevId).then(async () => {
        const notifId = await scheduleRestDoneNotification(
          remaining,
          t("live.rest_done_title"),
          t("live.rest_done_body"),
        );
        if (restEndMsRef.current === nextEnd) {
          restNotifIdRef.current = notifId;
          saveRestTimer({ endMs: nextEnd, durationSec: nextDur, notifId });
        } else if (notifId) {
          void cancelRestNotification(notifId);
        }
      });
    },
    [stopRest],
  );

  // Dinlenme sayacı tik'i (tEnd - Date.now())
  useEffect(() => {
    if (restEndMs == null) return;
    const tick = () => {
      const left = Math.ceil((restEndMs - Date.now()) / 1000);
      if (left <= 0) {
        restEndMsRef.current = null;
        restNotifIdRef.current = null;
        restDurationRef.current = 0;
        setRestEndMs(null);
        setRestDurationSec(0);
        setRestRemainingSec(0);
        clearRestTimer();
        triggerHaptic("restDone", stateRef.current.prefs?.haptics !== false);
      } else {
        setRestRemainingSec(left);
      }
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [restEndMs]);

  const checkStaleLive = useCallback((): StaleCheckResult => {
    const res = applyStaleCheck(stateRef.current, Date.now());
    if (res.resolved) {
      stopRest();
      persistState(stateRef.current);
    }
    return res;
  }, [persistState, stopRest]);

  // AppState active olduğunda + 30 sn interval'de stale kontrolü ve rest timer yeniden hesabı
  useEffect(() => {
    const handleAppState = (next: AppStateStatus) => {
      if (next === "active") {
        checkStaleLive();
        const end = restEndMsRef.current;
        if (end != null) {
          const left = Math.ceil((end - Date.now()) / 1000);
          if (left <= 0) {
            stopRest();
          } else {
            setRestRemainingSec(left);
          }
        }
      }
    };
    const sub = AppState.addEventListener("change", handleAppState);
    const iv = setInterval(() => {
      checkStaleLive();
    }, 30_000);
    return () => {
      sub.remove();
      clearInterval(iv);
    };
  }, [checkStaleLive, stopRest]);

  // Sistem pencereleri (Alert) ve klavye de seçilen temada açılsın.
  useEffect(() => {
    Appearance.setColorScheme(themeMode === "system" ? "auto" : themeMode);
  }, [themeMode]);

  const handleSetThemeMode = useCallback((mode: ThemeMode) => {
    setThemePref(mode);
    setThemeModeState(mode);
  }, []);

  const handleSetLangPref = useCallback((pref: LangPref) => {
    setCoreLangPref(pref);
    setLangPrefState(pref);
    setActiveLang(currentLang());
  }, []);

  const handleAddManualSet = useCallback(
    (input: ManualSetInput) => {
      const entry = addManualSet(stateRef.current, input, Date.now());
      if (entry) persistState(stateRef.current);
    },
    [persistState],
  );

  const handleDeleteEntrySet = useCallback(
    (entryId: string, setIndex: number): boolean => {
      const ok = deleteEntrySet(stateRef.current, entryId, setIndex);
      if (ok) persistState(stateRef.current);
      return ok;
    },
    [persistState],
  );

  const handleStartLiveSession = useCallback(
    (progId: string | null): LiveSession => {
      const live = startLiveSession(stateRef.current, progId, Date.now());
      persistState(stateRef.current);
      return live;
    },
    [persistState],
  );

  const handleAddExerciseToLive = useCallback(
    (ex: string, targetSets?: number): number | null => {
      const idx = addExerciseToLive(stateRef.current, ex, targetSets);
      if (idx != null) persistState(stateRef.current);
      return idx;
    },
    [persistState],
  );

  const handleCompleteLiveSet = useCallback(
    (input: LiveSetInput): CompleteLiveSetResult => {
      const res = completeLiveSet(stateRef.current, input, Date.now());
      if (res.ok) {
        persistState(stateRef.current);
        triggerHaptic("set", stateRef.current.prefs?.haptics !== false);
        if (stateRef.current.autoRest !== false && res.restSeconds > 0) {
          startRest(res.restSeconds);
        }
      }
      return res;
    },
    [persistState, startRest],
  );

  const handleFinishLiveSession = useCallback((): FinishLiveResult => {
    const res = finishLiveSession(stateRef.current, Date.now());
    if (res.finished) {
      stopRest();
      persistState(stateRef.current);
      triggerHaptic("finish", stateRef.current.prefs?.haptics !== false);
    }
    return res;
  }, [persistState, stopRest]);

  const handleUpdateSessionDuration = useCallback(
    (sessionId: string, minutes: number): boolean => {
      const ok = updateSessionDuration(stateRef.current, sessionId, minutes);
      if (ok) persistState(stateRef.current);
      return ok;
    },
    [persistState],
  );

  const handleDeleteSessionDuration = useCallback(
    (sessionId: string): boolean => {
      const ok = deleteSessionDuration(stateRef.current, sessionId);
      if (ok) persistState(stateRef.current);
      return ok;
    },
    [persistState],
  );

  const handleExportBackup = useCallback((): BackupPayload => {
    const payload = buildBackupPayload(stateRef.current, Date.now());
    persistState(stateRef.current);
    return payload;
  }, [persistState]);

  const handleImportBackup = useCallback(
    (rawJson: string, mode: "merge" | "replace"): BackupImportResult => {
      const res = persistence.importBackup(rawJson, mode);
      if (res.ok && mode === "replace") stopRest();
      return res;
    },
    [persistence, stopRest],
  );

  const handleUpdateState = useCallback(
    (mutator: (draft: State) => void) => {
      mutator(stateRef.current);
      persistState(stateRef.current);
    },
    [persistState],
  );

  const handleSaveProgram = useCallback(
    (input: SaveProgramInput): SaveProgramResult => {
      const res = saveProgram(stateRef.current, input, Date.now());
      if (res.ok) persistState(stateRef.current);
      return res;
    },
    [persistState],
  );

  const handleCopyProgram = useCallback(
    (id: string): Stamped | null => {
      const copy = copyProgram(stateRef.current, id, Date.now());
      if (copy) persistState(stateRef.current);
      return copy;
    },
    [persistState],
  );

  const handleDeleteProgram = useCallback(
    (id: string): DeletedProgram | null => {
      const deleted = deleteProgram(stateRef.current, id, Date.now());
      if (deleted) persistState(stateRef.current);
      return deleted;
    },
    [persistState],
  );

  const handleRestoreProgram = useCallback(
    (deleted: DeletedProgram): boolean => {
      const ok = restoreProgram(stateRef.current, deleted);
      if (ok) persistState(stateRef.current);
      return ok;
    },
    [persistState],
  );

  const handleApplyPreset = useCallback(
    (presetId: string, days: number, placeInPlan: boolean): ApplyPresetResult | null => {
      const res = applyPreset(stateRef.current, presetId, days, placeInPlan, Date.now());
      if (res) persistState(stateRef.current);
      return res;
    },
    [persistState],
  );

  const palette = useMemo(
    () => getPalette(themeMode, systemScheme),
    [themeMode, systemScheme],
  );

  const value = useMemo<AppStoreValue>(
    () => ({
      ready,
      state: appState,
      lang: activeLang,
      langPref: langPrefState,
      setLangPref: handleSetLangPref,
      themeMode,
      setThemeMode: handleSetThemeMode,
      palette,
      startRest,
      stopRest,
      adjustRest,
      addManualSet: handleAddManualSet,
      deleteEntrySet: handleDeleteEntrySet,
      startLiveSession: handleStartLiveSession,
      addExerciseToLive: handleAddExerciseToLive,
      completeLiveSet: handleCompleteLiveSet,
      finishLiveSession: handleFinishLiveSession,
      checkStaleLive,
      updateSessionDuration: handleUpdateSessionDuration,
      deleteSessionDuration: handleDeleteSessionDuration,
      exportBackup: handleExportBackup,
      importBackup: handleImportBackup,
      updateState: handleUpdateState,
      saveProgram: handleSaveProgram,
      copyProgram: handleCopyProgram,
      deleteProgram: handleDeleteProgram,
      restoreProgram: handleRestoreProgram,
      applyPreset: handleApplyPreset,
    }),
    [
      ready,
      appState,
      activeLang,
      langPrefState,
      handleSetLangPref,
      themeMode,
      handleSetThemeMode,
      palette,
      startRest,
      stopRest,
      adjustRest,
      handleAddManualSet,
      handleDeleteEntrySet,
      handleStartLiveSession,
      handleAddExerciseToLive,
      handleCompleteLiveSet,
      handleFinishLiveSession,
      checkStaleLive,
      handleUpdateSessionDuration,
      handleDeleteSessionDuration,
      handleExportBackup,
      handleImportBackup,
      handleUpdateState,
      handleSaveProgram,
      handleCopyProgram,
      handleDeleteProgram,
      handleRestoreProgram,
      handleApplyPreset,
    ],
  );

  const restValue = useMemo<RestValue>(
    () => ({
      restRemainingSec,
      restDurationSec,
      startRest,
      stopRest,
      adjustRest,
    }),
    [restRemainingSec, restDurationSec, startRest, stopRest, adjustRest],
  );

  return (
    <PaletteContext.Provider value={palette}>
      <AppStoreContext.Provider value={value}>
        <RestContext.Provider value={restValue}>
          <StoreBridgeContext.Provider value={persistence}>{children}</StoreBridgeContext.Provider>
        </RestContext.Provider>
      </AppStoreContext.Provider>
    </PaletteContext.Provider>
  );
}

export function useAppStore(): AppStoreValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error("useAppStore must be used inside AppStoreProvider");
  }
  return ctx;
}

export function usePalette(): Palette {
  const ctx = useContext(PaletteContext);
  if (!ctx) {
    throw new Error("usePalette must be used inside AppStoreProvider");
  }
  return ctx;
}

export function useRest(): RestValue {
  const ctx = useContext(RestContext);
  if (!ctx) {
    throw new Error("useRest must be used inside AppStoreProvider");
  }
  return ctx;
}

/** Senkron motorunun köprüsü: değer sabittir, state değişince yeniden çizim doğurmaz. */
export function useStoreBridge(): StoreBridge {
  const ctx = useContext(StoreBridgeContext);
  if (!ctx) {
    throw new Error("useStoreBridge must be used inside AppStoreProvider");
  }
  return ctx;
}
