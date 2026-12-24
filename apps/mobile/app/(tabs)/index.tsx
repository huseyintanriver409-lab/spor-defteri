import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { niceDate, ymd } from "@spor-defteri/core/dates";
import { t, tCount } from "@spor-defteri/core/i18n";
import { programName } from "@spor-defteri/core/programs";
import { BodyMap } from "../../src/components/body/BodyMap";
import { useFocusedNow } from "../../src/components/progress/useFocusedNow";
import { AppText, Button, Card } from "../../src/components/ui";
import { useAppStore } from "../../src/store/AppStoreContext";
import type { LiveSession } from "../../src/store/f1Actions";
import { homeSummary } from "../../src/store/homeSummary";
import { createTapGuard } from "../../src/store/tapGuard";
import { space, TOUCH } from "../../src/theme";

export default function HomeScreen() {
  const { state, palette, lang, startLiveSession } = useAppStore();
  const router = useRouter();
  const now = useFocusedNow();
  const [acceptTap] = useState(() => createTapGuard());
  const { days, sets, trained, streak, program, planned, readiness, data } = useMemo(
    () => homeSummary(state, new Date(now)), [state, now, lang]);
  const live = state.live as LiveSession | null;
  const start = (id: string | null) => {
    if (!acceptTap()) return;
    if (!live) startLiveSession(id);
    router.push("/live");
  };
  const unit = streak && t("streak.unit_" + streak.kind + (streak.count === 1 ? "_one" : ""));
  const goal = state.goal;
  return (
    <ScrollView style={{ backgroundColor: palette.bg }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: live ? 92 : space.xl }}>
      <View style={[styles.row, { marginBottom: space.md }]}>
        <AppText variant="semi" style={styles.grow}>{niceDate(ymd(new Date(now)))}</AppText>
        {streak && unit && <View accessible accessibilityLabel={t("streak.title", { n: streak.count, unit })}
          style={styles.row}>
          <Ionicons name="flame" size={20} color={streak.count ? palette.primary : palette.textMuted} />
          <AppText variant="semi">{streak.count} {unit}</AppText>
        </View>}
      </View>

      <Card style={styles.hero}>
        {trained && <AppText variant="semi" style={{ color: palette.success }}>✓ {t("home.trained_today")}</AppText>}
        {live ? (
          <AppText variant="title">{live.items?.[live.idx]?.ex || t("home.workout")}</AppText>
        ) : program ? (
          <>
            <AppText variant="eyebrow">{planned ? t("html.legend_planned") : readiness == null ? t("home.free_day")
              : t("home.best_summary", { n: program.items.length, p: Math.round(readiness * 100) })}</AppText>
            <AppText variant="title">{programName(program) || t("mobile.program_fallback")}</AppText>
            {program.items.slice(0, 4).map((item, i) => (
              <View key={i} style={styles.row}>
                <AppText style={styles.grow} numberOfLines={1}>{item.ex}</AppText>
                <AppText variant="muted">{t("home.set_count", { n: item.sets })}</AppText>
              </View>
            ))}
            {program.items.length > 4 && <AppText variant="muted">+{program.items.length - 4}</AppText>}
          </>
        ) : <AppText variant="title">{t("home.free_day")}</AppText>}
        <Button variant="primary" size="xl" icon={live || program ? "play" : "add"}
          label={t(live ? "home.resume" : program ? (trained ? "home.restart" : "home.start") : "home.add_program")}
          onPress={() => live || program ? start(program?.id ?? null) : router.navigate({ pathname: "/programs", params: { section: "programs" } })} />
        {!live && <Button variant="quiet" label={t("home.empty_workout")} onPress={() => start(null)} />}
      </Card>

      <Card style={styles.hero}>
        <AppText variant="eyebrow">{t("html.week_title")}</AppText>
        <View style={styles.row}>
          <View style={styles.grow}>
            <AppText variant="title">{days} / {goal}</AppText>
            <AppText variant="muted">{tCount("home.workouts_label", days)}</AppText>
          </View>
          <View style={styles.grow}>
            <AppText variant="title">{sets}</AppText>
            <AppText variant="muted">{tCount("home.set_label", sets)}</AppText>
          </View>
        </View>
        <View accessible accessibilityRole="progressbar" accessibilityLabel={t("home.goal_aria", { d: days, g: goal })}
          style={{ height: space.sm, backgroundColor: palette.card3 }}>
          <View style={{ flex: 1, width: `${Math.min(100, days * 100 / Math.max(1, goal))}%`, backgroundColor: palette.primary }} />
        </View>
      </Card>

      {data && <Pressable accessibilityRole="button"
        accessibilityLabel={[t("home.recovery"), data.summary.label].join(", ")}
        onPress={() => router.navigate({ pathname: "/programs", params: { section: "recovery" } })}>
        <Card style={[styles.row, { minHeight: TOUCH }]}>
          <View style={styles.grow}>
            <BodyMap small sex={data.model} tiers={data.tiers} palette={palette} lang={lang}
              sorenessMuscles={data.sorenessMuscles} />
          </View>
          <View style={[styles.grow, { gap: space.sm }]}>
            <AppText variant="eyebrow">{t("home.recovery")}</AppText>
            <AppText variant="semi">{data.summary.label}</AppText>
          </View>
          <Ionicons name="chevron-forward" size={20} color={palette.textMuted} />
        </Card>
      </Pressable>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  grow: { flex: 1 },
  hero: { gap: space.md },
});
