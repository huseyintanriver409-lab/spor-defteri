import React, { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { Stack } from "expo-router";
import { fmtNum, t } from "@spor-defteri/core/i18n";
import { e1rm, platesFor, PLATE_WEIGHTS, warmupSets } from "@spor-defteri/core/training";
import { Choices, styles } from "../src/components/progress/Common";
import { fmt } from "../src/components/progress/logic";
import { AppText, Card, Chip, Input, ListRow, SectionTitle } from "../src/components/ui";
import { useAppStore } from "../src/store/AppStoreContext";
import { toggle } from "../src/store/profileActions";
import { space } from "../src/theme";

const labels = { rm: "html.rm_title", plate: "html.plate_title", warm: "html.warmup_title" };
type Tool = keyof typeof labels;
const options = Object.keys(labels) as Tool[];
const percentages = [[100,1],[95,2],[90,4],[85,6],[80,8],[75,10],[70,12],[65,15],[60,18],[50,25]];
const kg = (n: number) => fmtNum(n) + " " + t("tools.u_kg");

function Field({ label, value, change, integer }: {
  label: string; value: string; change: (v: string) => void; integer?: boolean;
}) {
  return <View style={{ flex: 1 }}>
    <Input label={label} value={value} selectTextOnFocus keyboardType={integer ? "number-pad" : "decimal-pad"}
      maxLength={integer ? 3 : 7} onChangeText={v => {
        if ((integer ? /^\d*$/ : /^\d{0,4}([.,]\d{0,2})?$/).test(v)) change(v);
      }} />
  </View>;
}

function plateText(target: number, bar: number, plates: number[]) {
  if (target < bar) return t("tools.target_below_bar");
  if (target === bar) return t("tools.only_bar");
  const { used, rest } = platesFor((target - bar) / 2, plates);
  const counts = new Map<number, number>();
  for (const w of used) counts.set(w, (counts.get(w) ?? 0) + 1);
  const parts = [...counts].map(([w, count]) => count + " × " + kg(w));
  if (rest > 0.00001) parts.push(t("tools.not_met", { kg: fmtNum(Math.round(rest * 200) / 100) }));
  return parts.join(" · ");
}

export default function Tools() {
  const { state, updateState, lang } = useAppStore();
  const [tool, choose] = useState<Tool>("rm");
  const [weight, setWeight] = useState("80");
  const [reps, setReps] = useState("5");
  const [bar, setBar] = useState("20");
  const w = Number(weight.replace(",", ".")), b = Number(bar.replace(",", "."));
  const one = e1rm(w, Math.min(Number(reps), 15));
  const plates: number[] = state.plates;
  const result = useMemo(() => {
    if (!(w > 0) || !bar || !Number.isFinite(b) || tool === "rm") return [];
    const sets = tool === "warm" && w >= b ? warmupSets(w, b) : [];
    return [...sets, { w, r: 0 }].map(set => ({ ...set,
      side: b || tool === "plate" ? plateText(set.w, b, plates) : "" }));
  }, [w, b, bar, plates, tool, lang]);

  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 92 }}>
    <Stack.Screen options={{ title: t("html.profile_tools") }} />
    <Choices items={options} value={tool} choose={choose} label={id => t(labels[id])} />
    <View style={styles.row}>
      <Field label={t(tool === "plate" ? "html.plate_target" : "html.rm_weight_label")} value={weight} change={setWeight} />
      {tool === "rm" ? <Field label={t("html.reps_label")} value={reps} change={setReps} integer />
        : <Field label={t("live.f_bar") + " (" + t("tools.u_kg") + ")"} value={bar} change={setBar} />}
    </View>
    {tool === "rm" ? one > 0 && <Card>
      <AppText variant="display">{fmt(one)} {t("tools.u_kg")}</AppText>
      {Number(reps) > 12 && <AppText variant="small">{t("tools.rm_caveat")}</AppText>}
      {percentages.map(([p, r]) => <ListRow key={p} title={p + "% · " + fmt(one * p / 100) + " " + t("tools.u_kg")}
        right={<AppText variant="muted">≈ {r} {t("baseline.u_reps")}</AppText>} />)}
    </Card> : <>
      {!!result.length && <Card>
        {(b > 0 || tool === "plate") && <AppText variant="eyebrow">{t("tools.h_each_side")}</AppText>}
        {result.map(set => <ListRow key={set.w} title={set.r ? kg(set.w) + " × " + set.r
          : t(tool === "warm" ? "tools.work_set" : "tools.weight") + " · " + kg(set.w)} subtitle={set.side} />)}
      </Card>}
      <SectionTitle label={t("html.plates_title")} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        {PLATE_WEIGHTS.map(p => <Chip key={p} label={kg(p)} selected={plates.includes(p)} tone="accent"
          onPress={() => updateState(s => { s.plates = toggle<number>(s.plates, p).sort((a,b) => b-a); })} />)}
      </View>
    </>}
  </ScrollView>;
}
