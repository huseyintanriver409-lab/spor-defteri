import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Switch, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t } from "@spor-defteri/core/i18n";
import { isRot, type Plan } from "@spor-defteri/core/plan";
import { programById, type ProgramDef } from "@spor-defteri/core/programs";
import { presetWeek } from "@spor-defteri/core/weekly-load";
import { WeeklyMap } from "../src/components/programs/WeeklyMap";
import { createExerciseMeta } from "../src/store/exerciseMuscles";
import { AppText, Button, Chip } from "../src/components/ui";
import { Movements } from "../src/components/programs/Movements";
import { useAppStore } from "../src/store/AppStoreContext";
import { presetPlanSummary } from "../src/store/programActions";
import { createTapGuard } from "../src/store/tapGuard";
import { space, TOUCH } from "../src/theme";

function weeklyText(id: string, days: number) {
  const summary = presetPlanSummary(id, days);
  if (!summary) return "";
  const weeks = summary.weeks.map(week => week.map(day =>
    `${t("programs.wd_" + day.code.toLowerCase())} ${day.sessionName ?? t("presets.workout")}`
  ).join(" · "));
  return summary.rotates ? t("presets.rot_summary", { this_week: weeks[0], next_week: weeks[1] }) : weeks[0];
}

function Section({ title, lines }: { title: string; lines: string[] }) {
  const [open, setOpen] = useState(false);
  const { palette } = useAppStore();
  return (
    <View style={{ borderTopWidth: 1, borderColor: palette.border, gap: space.sm }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ minHeight: TOUCH, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <AppText variant="semi">{title}</AppText>
        <AppText>{open ? "−" : "+"}</AppText>
      </Pressable>
      {open && lines.map((line, i) => <AppText key={i} variant="muted">{line}</AppText>)}
    </View>
  );
}

export default function ProgramPreset() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, lang } = useAppStore();
  const preset = useMemo(() => programById(id), [id, lang]);
  if (!ready) return null;
  if (!preset) return <Button label={t("mobile.go_back")} onPress={() => router.back()} />;
  return <Detail key={preset.id} preset={preset} />;
}

function Detail({ preset }: { preset: ProgramDef }) {
  const { state, palette, applyPreset, lang } = useAppStore();
  const insets = useSafeAreaInsets();
  const plan = state.plan as Plan;
  const hasPlan = Object.keys(plan.days).length > 0 || isRot(plan);
  const [days, setDays] = useState(preset.days.includes(3) ? 3 : preset.days[0]);
  const [placement, setPlacement] = useState<boolean | null>(null);
  const place = placement ?? !hasPlan;
  const [allowAdd] = useState(() => createTapGuard());
  const summary = useMemo(() => weeklyText(preset.id, days), [preset.id, days, lang]);
  const meta = useMemo(() => createExerciseMeta(state), [state]);
  const week = useMemo(() => presetWeek(preset, days, meta.musclesOf), [preset, days, meta]);

  function add() {
    if (!allowAdd()) return;
    if (applyPreset(preset.id, days, place)) router.dismissTo({ pathname: "/programs", params: { section: "programs" } });
  }

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: insets.bottom + space.xl }}>
      <Stack.Screen options={{ title: preset.name }} />
      <AppText variant="muted">{preset.short}</AppText>
      <AppText variant="semi">{t("presets.days_q")}</AppText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        {preset.days.map(n => <Chip key={n} label={t("presets.n_days", { n })} tone="accent"
          selected={days === n} onPress={() => setDays(n)} />)}
      </View>
      <AppText accessibilityLiveRegion="polite">{summary}</AppText>
      <WeeklyMap week={week} />
      {preset.sessions.map(session => (
        <View key={session.name} style={{ gap: space.sm, paddingVertical: space.sm }}>
          <AppText variant="title">{preset.sessions.length > 1
            ? t("presets.workout_named", { name: session.name }) : t("presets.workout_cap")}</AppText>
          <Movements items={session.items.map(([ex, sets, reps]) => ({ ex, sets, reps }))} />
        </View>
      ))}
      <Section title={t("presets.who")} lines={[preset.who]} />
      <Section title={t("presets.progression")} lines={preset.progression} />
      <Section title={t("presets.stall")} lines={[preset.stall]} />
      <Section title={t("presets.tips")} lines={[...preset.tips, t("presets.source", { src: preset.source })]} />
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: TOUCH }}>
        <AppText variant="semi" style={{ flex: 1 }}>{t("presets.place")}</AppText>
        <Switch accessibilityLabel={t("presets.place")} value={place} onValueChange={setPlacement}
          hitSlop={10} thumbColor={palette.text} trackColor={{ true: palette.primary, false: palette.line2 }} />
      </View>
      {place && hasPlan && <AppText accessibilityLiveRegion="polite">{t("mobile.plan_replace_warn")}</AppText>}
      <Button label={t("bodymap.add")} variant="primary" onPress={add} />
    </ScrollView>
  );
}
