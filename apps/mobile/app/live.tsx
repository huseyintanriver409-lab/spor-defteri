import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { showAlert } from "../src/components/showAlert";
import { t } from "@spor-defteri/core/i18n";
import { space } from "../src/theme";
import { AppText, Button } from "../src/components/ui";
import { ExerciseStrip } from "../src/components/live/ExerciseStrip";
import { LiveHeader } from "../src/components/live/LiveHeader";
import { LoggedSets } from "../src/components/live/LoggedSets";
import { RestBar } from "../src/components/live/RestBar";
import { SetEntry, type SetType } from "../src/components/live/SetEntry";
import { WarmupGuide } from "../src/components/live/WarmupGuide";
import { parseNum } from "../src/components/live/values";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Notifications from "expo-notifications";
import { CARDIO, LIB, YOGA } from "@spor-defteri/core/library";
import { requirementOf } from "@spor-defteri/core/equipment";
import { resolveExerciseName } from "@spor-defteri/core/names";
import { sessionEntries, targetSets } from "@spor-defteri/core/session-load";
import { timedExercise, type WorkSet } from "@spor-defteri/core/training";
import { useAppStore } from "../src/store/AppStoreContext";
import type { LiveSession } from "../src/store/f1Actions";
import {
  afterWarmupLogged,
  buildWarmupPlan,
  skipRemainingWarmups,
  startWarmupStep,
  type WorkBackup,
} from "../src/store/warmupFlow";
import { createTapGuard } from "../src/store/tapGuard";
import { ExercisePickerModal } from "../src/components/ExercisePickerModal";
import { ensureNotificationPermission } from "../src/notifications/restTimer";

const KEEP_AWAKE_TAG = "spor-defteri-live-workout";
const CARDIO_SET = new Set(LIB[CARDIO] || []);
const YOGA_SET = new Set(LIB[YOGA] || []);
// Dinlenme sayacının bağlam güncellemelerini ekran mantığına iletme.
type WorkoutProps = Pick<ReturnType<typeof useAppStore>,
  "state" | "palette" | "lang" | "stopRest" | "addExerciseToLive" |
  "completeLiveSet" | "finishLiveSession" | "deleteEntrySet" | "updateState"
>;

export default function LiveWorkoutScreen() {
  const {
    state, palette, lang, stopRest, addExerciseToLive, completeLiveSet,
    finishLiveSession, deleteEntrySet, updateState,
  } = useAppStore();
  return <Workout {...{
    state, palette, lang, stopRest, addExerciseToLive, completeLiveSet,
    finishLiveSession, deleteEntrySet, updateState,
  }} />;
}

const Workout = React.memo(function Workout({
  state, palette, stopRest, addExerciseToLive, completeLiveSet,
  finishLiveSession, deleteEntrySet, updateState,
}: WorkoutProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const live = state.live as LiveSession | null;
  const [pickerVisible, setPickerVisible] = useState(false);
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);

  const [weightStr, setWeightStr] = useState("60");
  const [repsStr, setRepsStr] = useState("10");
  const [secStr, setSecStr] = useState("45");
  const [rir, setRir] = useState<number | null>(2);
  const [setType, setSetType] = useState<SetType>("");
  const [workBackup, setWorkBackup] = useState<WorkBackup | null>(null);
  const [acceptTap] = useState(() => createTapGuard());

  // Ekranı açık tut (prefs.wake)
  const keepAwakeEnabled = state.prefs?.wake !== false;
  const hasLive = Boolean(live);
  useEffect(() => {
    if (!keepAwakeEnabled || !hasLive) return;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [keepAwakeEnabled, hasLive]);

  // Bildirim izin durumu
  useEffect(() => {
    Notifications.getPermissionsAsync()
      .then(p => setNotifGranted(p.granted))
      .catch(() => setNotifGranted(false));
  }, []);

  const activeItem = live?.items?.[live.idx] ?? live?.items?.[0] ?? null;
  const activeEx = activeItem?.ex ?? "";

  // Hareket değişince son kayıttan otomatik doldur
  useEffect(() => {
    if (!activeEx) return;
    let latestTs = -1;
    let found: WorkSet | null = null;
    for (const e of state.entries) {
      if (e.ex !== activeEx || !Array.isArray(e.sets) || e.sets.length === 0) {
        continue;
      }
      const ts = typeof e.ts === "number" ? e.ts : 0;
      if (ts >= latestTs) {
        latestTs = ts;
        const sets = e.sets as WorkSet[];
        const lastWork = [...sets].reverse().find(s => s.t !== "w");
        found = lastWork ?? sets[sets.length - 1];
      }
    }
    if (found) {
      if (found.w != null) setWeightStr(String(found.w));
      if (found.sec != null && Number(found.sec) > 0) {
        setSecStr(String(found.sec));
      } else if (found.r != null) {
        setRepsStr(String(found.r));
      }
      setRir(found.rir != null && found.rir !== "" ? Number(found.rir) : 2);
    }
    setSetType("");
    setWorkBackup(null);
  }, [activeEx]);

  const doneByEx = useMemo(() => {
    const map = new Map<string, number>();
    if (!live) return map;
    const rows = sessionEntries(state.entries as any, live);
    for (const row of rows) {
      map.set(row.ex, (map.get(row.ex) ?? 0) + row.sets);
    }
    return map;
  }, [live, state.entries]);

  const allDone = useMemo(() => {
    if (!live || !live.items || live.items.length === 0) return false;
    return live.items.every(it => (doneByEx.get(it.ex) ?? 0) >= targetSets(it));
  }, [live, doneByEx]);

  const { isTimed, isCardio, barWeight } = useMemo(() => {
    if (!activeEx) return { isTimed: false, isCardio: false, barWeight: 0 };
    const resolved = resolveExerciseName(activeEx);
    const customItem = state.custom.find(c => c.name === activeEx);
    const cardio =
      CARDIO_SET.has(activeEx) ||
      CARDIO_SET.has(resolved) ||
      customItem?.group === CARDIO;
    const yoga =
      YOGA_SET.has(activeEx) ||
      YOGA_SET.has(resolved) ||
      customItem?.group === YOGA;
    const pref = state.exPrefs?.[activeEx]?.timed;
    const timed = timedExercise(
      activeEx,
      cardio,
      yoga,
      typeof pref === "boolean" ? pref : undefined,
    );
    const customEquip = state.custom
      .filter((c): c is { name: string; need?: string[] } => typeof c.name === "string")
      .map(c => ({
        name: c.name,
        need: Array.isArray(c.need) ? (c.need as string[]) : undefined,
      }));
    const prefBar = state.exPrefs?.[activeEx]?.bar;
    const bar =
      cardio || timed
        ? 0
        : prefBar != null && Number.isFinite(Number(prefBar))
          ? Number(prefBar)
          : requirementOf(activeEx, customEquip)?.need.includes("barbell")
            ? 20
            : 0;
    return { isTimed: timed, isCardio: cardio, barWeight: bar };
  }, [activeEx, state.custom, state.exPrefs]);

  const activeEntry = useMemo(() => {
    if (!live || !activeEx) return null;
    return (
      state.entries.find(e => e.date === live.date && e.ex === activeEx) ?? null
    );
  }, [live, activeEx, state.entries]);

  const activeDone = activeEx ? (doneByEx.get(activeEx) ?? 0) : 0;

  const warmDone = useMemo(() => {
    if (!activeEntry || !Array.isArray(activeEntry.sets)) return 0;
    const sid = live?.sessionId;
    return (activeEntry.sets as (WorkSet & { sid?: string })[]).filter(
      s => s.t === "w" && (!sid || s.sid === sid),
    ).length;
  }, [activeEntry, live?.sessionId]);

  const warmPlan = useMemo(() => {
    if (!activeEx || isCardio || isTimed || activeDone > 0) return [];
    const baseWorkWeight = workBackup ? workBackup.w : parseNum(weightStr);
    return buildWarmupPlan(baseWorkWeight, barWeight);
  }, [activeEx, isCardio, isTimed, activeDone, workBackup, weightStr, barWeight]);

  const handleSelectWarmup = (index: number) => {
    const currentWork: WorkBackup = {
      w: parseNum(weightStr),
      r: Math.max(1, Math.round(parseNum(repsStr))),
    };
    const res = startWarmupStep(warmPlan, index, currentWork, workBackup);
    if (!res) return;
    setWorkBackup(res.workBackup);
    setWeightStr(String(res.next.w));
    setRepsStr(String(res.next.r));
    setSetType("w");
  };

  const handleSkipWarmups = () => {
    const res = skipRemainingWarmups(workBackup);
    if (!res) return;
    setWorkBackup(null);
    setWeightStr(String(res.next.w));
    setRepsStr(String(res.next.r));
    setSetType("");
  };

  const handleSelectSetType = (nextType: SetType) => {
    if (nextType !== "w" && workBackup) {
      const res = skipRemainingWarmups(workBackup);
      if (res) {
        setWorkBackup(null);
        setWeightStr(String(res.next.w));
        setRepsStr(String(res.next.r));
      }
    }
    setSetType(nextType);
  };

  const handleSelectItemIdx = (index: number) => {
    updateState(draft => {
      if (draft.live) {
        (draft.live as LiveSession).idx = index;
      }
    });
  };

  const handleAddExercise = (exName: string) => {
    addExerciseToLive(exName, 3);
  };

  const handleCompleteSet = () => {
    if (!activeEx) {
      setPickerVisible(true);
      return;
    }
    if (!acceptTap()) return;
    const w = parseNum(weightStr);
    const loggedType = setType;
    if (isTimed) {
      const sec = Math.max(1, Math.round(parseNum(secStr)));
      completeLiveSet({
        ex: activeEx,
        w,
        sec,
        rir,
        t: loggedType || undefined,
      });
    } else {
      const r = Math.max(1, Math.round(parseNum(repsStr)));
      completeLiveSet({
        ex: activeEx,
        w,
        r,
        rir,
        t: loggedType || undefined,
      });
    }

    if (loggedType === "w") {
      if (workBackup) {
        const after = afterWarmupLogged(warmPlan, warmDone + 1, workBackup);
        setWorkBackup(after.workBackup);
        if (after.next) {
          setWeightStr(String(after.next.w));
          setRepsStr(String(after.next.r));
          setSetType(after.next.t);
        } else {
          setSetType("");
        }
      } else {
        setSetType("");
      }
    } else if (workBackup) {
      setWorkBackup(null);
    }
  };

  const handleRequestNotif = useCallback(async () => {
    const res = await ensureNotificationPermission();
    setNotifGranted(res.granted);
  }, []);

  const confirmFinish = () => {
    showAlert(
      t("mobile.finish_workout"),
      t("mobile.finish_confirm"),
      [
        { text: t("app.cancel"), style: "cancel" },
        {
          text: t("live.finish"),
          onPress: () => {
            finishLiveSession();
            router.back();
          },
        },
      ],
    );
  };

  const confirmCancel = () => {
    showAlert(
      t("mobile.cancel_workout_title"),
      t("mobile.cancel_workout_body"),
      [
        { text: t("mobile.back_btn"), style: "cancel" },
        {
          text: t("mobile.cancel_workout_btn"),
          style: "destructive",
          onPress: () => {
            stopRest();
            updateState(draft => {
              draft.live = null;
              draft.active = null;
            });
            router.back();
          },
        },
      ],
    );
  };

  const confirmDeleteSet = (entryId: string, setIndex: number) => {
    showAlert(
      t("log.delete_set"),
      t("mobile.confirm_del_set_n", { n: setIndex + 1 }),
      [
        { text: t("app.cancel"), style: "cancel" },
        {
          text: t("app.delete"),
          style: "destructive",
          onPress: () => {
            deleteEntrySet(entryId, setIndex);
          },
        },
      ],
    );
  };

  const root = [styles.root, { backgroundColor: palette.bg, paddingTop: insets.top }];
  if (!live) {
    return (
      <View style={[root, styles.empty, { paddingBottom: insets.bottom }]}>
        <AppText variant="title">{t("mobile.no_live")}</AppText>
        <Button label={t("mobile.go_back")} variant="primary" onPress={() => router.back()} />
      </View>
    );
  }

  const openPicker = () => setPickerVisible(true);
  return (
    <View style={root}>
      <LiveHeader start={live.start} allDone={allDone}
        onMinimize={() => router.back()} onFinish={confirmFinish} />
      {activeItem && (
        <ExerciseStrip live={live} doneByEx={doneByEx}
          onSelect={handleSelectItemIdx} onAdd={openPicker} />
      )}
      <ScrollView style={styles.root} contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="always">
        {allDone && (
          <Button size="sm" label={t("mobile.all_done_title")} icon="trophy"
            accessibilityLabel={t("mobile.finish_workout")} onPress={confirmFinish} />
        )}
        {!activeItem ? (
          <Button variant="primary" label={t("mobile.add_exercise")} icon="add" onPress={openPicker} />
        ) : (
          <SetEntry item={activeItem} done={activeDone}
            weight={weightStr} onWeight={setWeightStr} timed={isTimed}
            amount={isTimed ? secStr : repsStr} onAmount={isTimed ? setSecStr : setRepsStr}
            rir={rir} onRir={setRir} setType={setType} onType={handleSelectSetType}>
            <WarmupGuide plan={warmPlan} done={warmDone} backup={workBackup}
              onSelect={handleSelectWarmup} onSkip={handleSkipWarmups} />
          </SetEntry>
        )}
        {activeItem && activeEntry && Array.isArray(activeEntry.sets) && activeEntry.sets.length > 0 && (
          <LoggedSets sets={activeEntry.sets as WorkSet[]} entryId={String(activeEntry.id)}
            onDelete={confirmDeleteSet} />
        )}
        <View style={styles.footer}>
          <Button style={styles.root} label={t("mobile.cancel_workout_title")}
            variant="danger" onPress={confirmCancel} />
        </View>
      </ScrollView>
      <RestBar showPermission={notifGranted === false} onRequest={handleRequestNotif}>
        {activeItem && (
          <Button size="xl" icon="checkmark-done" label={t("live.complete")}
            variant={allDone ? "secondary" : "primary"} onPress={handleCompleteSet} />
        )}
      </RestBar>
      <ExercisePickerModal
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        onSelect={handleAddExercise}
        selected={activeEx}
        topInset
      />
    </View>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1 },
  empty: { alignItems: "center", justifyContent: "center", gap: space.lg },
  body: { padding: space.lg, gap: space.md },
  footer: { flexDirection: "row", gap: space.sm, marginVertical: space.lg },
});
