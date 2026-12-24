import React, { useCallback, useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { showAlert } from "../src/components/showAlert";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { parse, ymd } from "@spor-defteri/core/dates";
import { t } from "@spor-defteri/core/i18n";
import { type WorkSet } from "@spor-defteri/core/training";
import { useAppStore } from "../src/store/AppStoreContext";
import { readSet } from "../src/store/setText";
import { createTapGuard } from "../src/store/tapGuard";
import { ExercisePickerModal } from "../src/components/ExercisePickerModal";
import { triggerHaptic } from "../src/notifications/restTimer";
import { space } from "../src/theme";
import { ManualSetForm, type LogSetType } from "../src/components/log/ManualSetForm";
import { DaySets, type DayEntryItem } from "../src/components/log/DaySets";

import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusedNow } from "../src/components/progress/useFocusedNow";
import { latestSet, logDate, logExercise } from "../src/store/homeSummary";
import { createExerciseMeta } from "../src/store/exerciseMuscles";
import { IconButton } from "../src/components/ui";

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

export default function LogScreen() {
  const { ready } = useAppStore();
  const { date, ex } = useLocalSearchParams<{ date?: string; ex?: string }>();
  return ready ? <LogForm key={JSON.stringify([date, ex])} date={date} ex={ex} /> : null;
}

function LogForm({ date, ex }: { date?: string; ex?: string }) {
  const { state, palette, lang, addManualSet, deleteEntrySet } = useAppStore();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const today = ymd(new Date(useFocusedNow("day")));
  const [selectedDate, setSelectedDate] = useState(() => logDate(date, today));
  const [selectedEx, setSelectedEx] = useState(() => logExercise(state, ex));
  const [pickerVisible, setPickerVisible] = useState(false);
  const last = useMemo(() => latestSet(state, selectedEx)?.set, [state, selectedEx]);
  const meta = useMemo(() => createExerciseMeta(state), [state]);
  const isTimed = meta.isTimed(selectedEx), isCardio = meta.isCardio(selectedEx);
  const [weightStr, setWeightStr] = useState(String(last?.w ?? 0));
  const [repsStr, setRepsStr] = useState(String(last?.r ?? 10));
  const [secStr, setSecStr] = useState(String(last?.sec || 45));
  const [rir, setRir] = useState<number | null>(() => last?.rir != null && last.rir !== "" ? Number(last.rir) : null);
  const [setType, setSetType] = useState<LogSetType>("");
  const [acceptTap] = useState(() => createTapGuard());

  const fillFromLast = useCallback((name: string) => {
    const set = latestSet(state, name)?.set;
    setWeightStr(String(set?.w ?? 0));
    setRepsStr(String(set?.r ?? 10));
    setSecStr(String(set?.sec || 45));
    setRir(set?.rir != null && set.rir !== "" ? Number(set.rir) : null);
  }, [state]);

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
        setRepsStr(prev => String(Math.max(isCardio ? 0 : 1, Math.round((parseNum(prev) + delta) * 10) / 10)));
      }
    },
    [isTimed, isCardio],
  );

  const handleSaveSet = useCallback(() => {
    if (!selectedEx || selectedDate > today) return;
    const values = readSet(parseNum(weightStr), parseNum(isTimed ? secStr : repsStr), isTimed, isCardio);
    if ("error" in values) return showAlert(t(values.error));
    if (!acceptTap()) return;
    addManualSet({
      date: selectedDate,
      ex: selectedEx,
      ...values,
      rir: isCardio ? null : rir,
      t: isCardio ? undefined : setType || undefined,
    });
    if (setType === "w") {
      setSetType("");
    }
    triggerHaptic("set", state.prefs?.haptics !== false);
  }, [
    acceptTap,
    today,
    weightStr,
    isTimed,
    isCardio,
    secStr,
    repsStr,
    addManualSet,
    selectedDate,
    selectedEx,
    rir,
    setType,
    state.prefs?.haptics,
  ]);

  const handlePrevDate = useCallback(() => {
    setSelectedDate(d => shiftYmd(d, -1));
  }, []);

  const handleNextDate = useCallback(() => {
    setSelectedDate(d => d < today ? shiftYmd(d, 1) : d);
  }, [today]);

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
    fillFromLast(selectedEx);
  }, [fillFromLast, selectedEx]);

  const dayEntries = useMemo<DayEntryItem[]>(
    () =>
      state.entries
        .filter(
          e => e.date === selectedDate && Array.isArray(e.sets) && e.sets.length > 0,
        )
        .map(e => ({
          id: String(e.id),
          ex: String(e.ex),
          cardio: meta.isCardio(String(e.ex)),
          sets: e.sets as WorkSet[],
        })),
    [state.entries, selectedDate, meta],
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
      <Stack.Screen options={{
        title: t("mhome.add"),
        gestureEnabled: !pickerVisible,
        headerBackVisible: false,
        headerLeft: () => <IconButton icon="arrow-back" accessibilityLabel={t("mhome.back")}
          onPress={() => pickerVisible ? setPickerVisible(false) : router.canGoBack() ? router.back() : router.replace("/history")} />,
      }} />
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + space.xl },
        ]}
        keyboardShouldPersistTaps="always"
      >
        <ManualSetForm
          selectedDate={selectedDate}
          today={today}
          selectedEx={selectedEx}
          isTimed={isTimed}
          isCardio={isCardio}
          hasLastSet={Boolean(last)}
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
