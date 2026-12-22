import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { showAlert } from "../../src/components/showAlert";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { parse, ymd } from "@spor-defteri/core/dates";
import { t } from "@spor-defteri/core/i18n";
import { CARDIO, LIB, YOGA } from "@spor-defteri/core/library";
import { resolveExerciseName } from "@spor-defteri/core/names";
import { programName, type NamedProgram } from "@spor-defteri/core/programs";
import { timedExercise, type WorkSet } from "@spor-defteri/core/training";
import { useAppStore } from "../../src/store/AppStoreContext";
import { visiblePrograms } from "../../src/store/programActions";
import { createTapGuard } from "../../src/store/tapGuard";
import { ExercisePickerModal } from "../../src/components/ExercisePickerModal";
import { triggerHaptic } from "../../src/notifications/restTimer";
import { space } from "../../src/theme";
import { StartPanel, type ProgramChipItem } from "../../src/components/log/StartPanel";
import { ManualSetForm, type LogSetType } from "../../src/components/log/ManualSetForm";
import { DaySets, type DayEntryItem } from "../../src/components/log/DaySets";

const CARDIO_SET = new Set(LIB[CARDIO] || []);
const YOGA_SET = new Set(LIB[YOGA] || []);

function shiftYmd(dateStr: string, deltaDays: number): string {
  const d = parse(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return ymd(d);
}

function parseNum(raw: string): number {
  const normalized = raw.replace(",", ".").trim();
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function isValidYmd(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return (
    dt.getFullYear() === y &&
    dt.getMonth() === m - 1 &&
    dt.getDate() === d
  );
}

export default function LogScreen() {
  const {
    state,
    palette,
    lang,
    addManualSet,
    deleteEntrySet,
    startLiveSession,
  } = useAppStore();
  const router = useRouter();
  const { date, ts } = useLocalSearchParams<{ date?: string; ts?: string }>();

  const today = ymd(new Date());
  const [selectedDate, setSelectedDate] = useState(today);

  useEffect(() => {
    if (!isValidYmd(date)) return;
    setSelectedDate(date);
    router.setParams({ date: undefined, ts: undefined });
  }, [date, ts]);
  const [selectedEx, setSelectedEx] = useState("Bench Press (Barbell)");
  const [pickerVisible, setPickerVisible] = useState(false);

  const [weightStr, setWeightStr] = useState("60");
  const [repsStr, setRepsStr] = useState("10");
  const [secStr, setSecStr] = useState("45");
  const [rir, setRir] = useState<number | null>(2);
  const [setType, setSetType] = useState<LogSetType>("");
  const [acceptTap] = useState(() => createTapGuard());

  const programChips = useMemo<ProgramChipItem[]>(
    () =>
      visiblePrograms(state).map(p => ({
        id: String(p.id),
        label:
          programName(p as unknown as NamedProgram) ||
          t("mobile.program_fallback"),
      })),
    [state, lang],
  );

  const isTimed = useMemo(() => {
    const resolved = resolveExerciseName(selectedEx);
    const customItem = state.custom.find(c => c.name === selectedEx);
    const isCardio =
      CARDIO_SET.has(selectedEx) ||
      CARDIO_SET.has(resolved) ||
      customItem?.group === CARDIO;
    const isYoga =
      YOGA_SET.has(selectedEx) ||
      YOGA_SET.has(resolved) ||
      customItem?.group === YOGA;
    const pref = state.exPrefs?.[selectedEx]?.timed;
    return timedExercise(
      selectedEx,
      isCardio,
      isYoga,
      typeof pref === "boolean" ? pref : undefined,
    );
  }, [selectedEx, state.custom, state.exPrefs]);

  const lastSetForEx = useMemo<WorkSet | null>(() => {
    let latestTs = -1;
    let found: WorkSet | null = null;
    for (const e of state.entries) {
      if (e.ex !== selectedEx || !Array.isArray(e.sets) || e.sets.length === 0) {
        continue;
      }
      const ts = typeof e.ts === "number" ? e.ts : 0;
      if (ts >= latestTs) {
        latestTs = ts;
        found = e.sets[e.sets.length - 1] as WorkSet;
      }
    }
    return found;
  }, [state.entries, selectedEx]);

  const fillFromLast = useCallback(
    (targetEx?: string) => {
      const ex = targetEx ?? selectedEx;
      let latestTs = -1;
      let found: WorkSet | null = null;
      for (const e of state.entries) {
        if (e.ex !== ex || !Array.isArray(e.sets) || e.sets.length === 0) {
          continue;
        }
        const ts = typeof e.ts === "number" ? e.ts : 0;
        if (ts >= latestTs) {
          latestTs = ts;
          found = e.sets[e.sets.length - 1] as WorkSet;
        }
      }
      if (!found) return;
      if (found.w != null) setWeightStr(String(found.w));
      if (found.sec != null && Number(found.sec) > 0) {
        setSecStr(String(found.sec));
      } else if (found.r != null) {
        setRepsStr(String(found.r));
      }
      setRir(
        found.rir != null && found.rir !== "" ? Number(found.rir) : null,
      );
    },
    [selectedEx, state.entries],
  );

  const handleSelectExercise = useCallback(
    (name: string) => {
      setSelectedEx(name);
      fillFromLast(name);
    },
    [fillFromLast],
  );

  const adjustWeight = useCallback((delta: number) => {
    setWeightStr(prev => {
      const next = Math.max(0, Math.round((parseNum(prev) + delta) * 100) / 100);
      return String(next);
    });
  }, []);

  const adjustRepsOrSec = useCallback(
    (delta: number) => {
      if (isTimed) {
        setSecStr(prev => String(Math.max(5, Math.round(parseNum(prev) + delta))));
      } else {
        setRepsStr(prev => String(Math.max(1, Math.round(parseNum(prev) + delta))));
      }
    },
    [isTimed],
  );

  const handleSaveSet = useCallback(() => {
    if (!acceptTap()) return;
    const w = parseNum(weightStr);
    if (isTimed) {
      const sec = Math.max(1, Math.round(parseNum(secStr)));
      addManualSet({
        date: selectedDate,
        ex: selectedEx,
        w,
        sec,
        rir,
        t: setType || undefined,
      });
    } else {
      const r = Math.max(1, Math.round(parseNum(repsStr)));
      addManualSet({
        date: selectedDate,
        ex: selectedEx,
        w,
        r,
        rir,
        t: setType || undefined,
      });
    }
    if (setType === "w") {
      setSetType("");
    }
    triggerHaptic("set", state.prefs?.haptics !== false);
  }, [
    acceptTap,
    weightStr,
    isTimed,
    secStr,
    repsStr,
    addManualSet,
    selectedDate,
    selectedEx,
    rir,
    setType,
    state.prefs?.haptics,
  ]);

  const handleStartLive = useCallback(
    (progId: string | null) => {
      if (!acceptTap()) return;
      startLiveSession(progId);
      router.push("/live" as Href);
    },
    [acceptTap, startLiveSession, router],
  );

  const handleStartFree = useCallback(() => {
    handleStartLive(null);
  }, [handleStartLive]);

  const handleReturnLive = useCallback(() => {
    if (!acceptTap()) return;
    router.push("/live" as Href);
  }, [acceptTap, router]);

  const handlePrevDate = useCallback(() => {
    setSelectedDate(d => shiftYmd(d, -1));
  }, []);

  const handleNextDate = useCallback(() => {
    setSelectedDate(d => shiftYmd(d, 1));
  }, []);

  const handleToday = useCallback(() => {
    setSelectedDate(today);
  }, [today]);

  const handleOpenPicker = useCallback(() => {
    setPickerVisible(true);
  }, []);

  const handleClosePicker = useCallback(() => {
    setPickerVisible(false);
  }, []);

  const handleFillLast = useCallback(() => {
    fillFromLast();
  }, [fillFromLast]);

  const dayEntries = useMemo<DayEntryItem[]>(
    () =>
      state.entries
        .filter(
          e => e.date === selectedDate && Array.isArray(e.sets) && e.sets.length > 0,
        )
        .map(e => ({
          id: String(e.id),
          ex: String(e.ex),
          sets: e.sets as WorkSet[],
        })),
    [state.entries, selectedDate],
  );

  const confirmDeleteSet = useCallback(
    (entryId: string, setIndex: number, exName: string) => {
      showAlert(
        t("log.delete_set"),
        t("mobile.confirm_del_set", { ex: exName, n: setIndex + 1 }),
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
    },
    [deleteEntrySet],
  );

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: state.live ? 92 : 28 },
        ]}
        keyboardShouldPersistTaps="always"
      >
        <StartPanel
          hasLive={Boolean(state.live)}
          programs={programChips}
          palette={palette}
          lang={lang}
          onReturnLive={handleReturnLive}
          onStartFree={handleStartFree}
          onStartProgram={handleStartLive}
        />

        <ManualSetForm
          selectedDate={selectedDate}
          today={today}
          selectedEx={selectedEx}
          isTimed={isTimed}
          hasLastSet={Boolean(lastSetForEx)}
          weightStr={weightStr}
          repsStr={repsStr}
          secStr={secStr}
          rir={rir}
          setType={setType}
          palette={palette}
          lang={lang}
          onPrevDate={handlePrevDate}
          onNextDate={handleNextDate}
          onToday={handleToday}
          onOpenPicker={handleOpenPicker}
          onFillLast={handleFillLast}
          onWeightChange={setWeightStr}
          onRepsChange={setRepsStr}
          onSecChange={setSecStr}
          onAdjustWeight={adjustWeight}
          onAdjustAmount={adjustRepsOrSec}
          onRirChange={setRir}
          onSetTypeChange={setSetType}
          onSaveSet={handleSaveSet}
        />

        <DaySets
          entries={dayEntries}
          isToday={selectedDate === today}
          palette={palette}
          lang={lang}
          onDeleteSet={confirmDeleteSet}
        />
      </ScrollView>

      <ExercisePickerModal
        visible={pickerVisible}
        onClose={handleClosePicker}
        onSelect={handleSelectExercise}
        selected={selectedEx}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: space.lg, gap: space.lg },
});
