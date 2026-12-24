import React, { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { Stack } from "expo-router";
import { shortDate, ymd } from "@spor-defteri/core/dates";
import { t } from "@spor-defteri/core/i18n";
import type { WorkSet } from "@spor-defteri/core/training";
import { ExercisePickerModal } from "../src/components/ExercisePickerModal";
import { Sheet, styles } from "../src/components/progress/Common";
import { Button, IconButton, Input, ListRow, SectionTitle } from "../src/components/ui";
import { showAlert } from "../src/components/showAlert";
import { useAppStore } from "../src/store/AppStoreContext";
import { createExerciseMeta } from "../src/store/exerciseMuscles";
import { baselinePatch, baselineProgress } from "../src/store/profileActions";
import { space } from "../src/theme";

function units(cardio: boolean, timed: boolean) {
  return cardio ? [t("baseline.u_min"), t("baseline.u_km")]
    : timed ? [t("baseline.u_extra_kg"), t("baseline.u_sec")] : [t("tools.u_kg"), t("baseline.u_reps")];
}

function Editor({ ex, cardio, timed, close }: { ex: string; cardio: boolean; timed: boolean; close: () => void }) {
  const { state, updateState } = useAppStore();
  const old = state.baseline[ex];
  const [weight, setWeight] = useState(String(old?.w || ""));
  const [amount, setAmount] = useState(String(old?.sec || old?.r || ""));
  const [first, second] = units(cardio, timed);
  function save() {
    const row = { ex, w: weight, ...(timed ? { sec: amount } : { r: amount }) };
    const day = ymd(new Date());
    if (![weight, amount].every(v => !v || /^([0-9]+[.,]?[0-9]*|[.,][0-9]+)$/.test(v))
      || (timed && !(Number(amount.replace(",", ".")) > 0))) return showAlert(t("profile.invalid_base"));
    let saved = false;
    updateState(s => { saved = baselinePatch(s, row, day); });
    if (!saved) return showAlert(t("profile.invalid_base"));
    close();
  }
  return <Sheet title={ex} close={close}>
    <View style={styles.row}>
      <View style={{ flex: 1 }}><Input label={first} keyboardType="decimal-pad" value={weight} onChangeText={setWeight} /></View>
      <View style={{ flex: 1 }}><Input label={second} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} /></View>
    </View>
    <Button label={t("baseline.save")} onPress={save} />
  </Sheet>;
}

export default function Baseline() {
  const { state, updateState, lang } = useAppStore();
  const [picker, show] = useState(false);
  const [exercise, edit] = useState("");
  const rows = useMemo(() => baselineProgress(state, lang), [state, lang]);
  const meta = useMemo(() => createExerciseMeta(state), [state]);

  function remove(ex: string) {
    showAlert(t("profile.remove", { name: ex }), undefined, [
      { text: t("app.cancel"), style: "cancel" },
      { text: t("library.delete"), style: "destructive", onPress: () => updateState(s => { delete s.baseline[ex]; }) },
    ]);
  }

  return <>
    <Stack.Screen options={{ title: t("profile.baseline") }} />
    <FlatList contentContainerStyle={{ padding: space.lg, paddingBottom: 92 }} data={rows} keyExtractor={row => row.ex}
      ListHeaderComponent={<>
        <Button label={t("baseline.add_move")} icon="add" onPress={() => show(true)} />
        {!!rows.length && <SectionTitle label={t("baseline.prog_head")} />}
      </>}
      renderItem={({ item: { ex, start, now, nowDate } }) => {
        const format = (set: WorkSet, date: string) => {
          const [a, b] = units(meta.isCardio(ex), !!set.sec);
          return [Number(set.w) ? set.w + " " + a : "", (set.sec || set.r) ? (set.sec || set.r) + " " + b : ""]
            .filter(Boolean).join(" × ") + " (" + shortDate(date) + ")";
        };
        return <View style={styles.row}>
          <ListRow title={ex} style={{ flex: 1 }} onPress={() => edit(ex)}
            subtitle={format(start, start.date) + " → " + (now ? format(now, nowDate) : t("baseline.no_workout_yet"))} />
          <IconButton icon="trash-outline" accessibilityLabel={t("baseline.del_row") + " " + ex} onPress={() => remove(ex)} />
        </View>;
      }} />
    <ExercisePickerModal visible={picker} onSelect={edit} onClose={() => show(false)} topInset />
    {!!exercise && <Editor ex={exercise} cardio={meta.isCardio(exercise)} timed={!!state.baseline[exercise]?.sec || meta.isTimed(exercise)} close={() => edit("")} />}
  </>;
}
