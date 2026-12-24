import React, { useMemo } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { t } from "@spor-defteri/core/i18n";
import { useAppStore } from "../../store/AppStoreContext";
import { power } from "../../store/progressStats";
import { AppText, SectionTitle, Button } from "../ui";
import { Empty, styles } from "./Common";
import { fmt } from "./logic";

export function Power() {
  const router = useRouter();
  const { state, palette } = useAppStore();
  const { bw, missingSex, score, level, lifts } = useMemo(() => power(state), [state]);
  const complete = <Button label={t("profile.complete")} onPress={() => router.navigate("/settings")} />;
  if (!bw) return complete;
  if (!state.entries.length) return <Empty />;
  return <>
    {missingSex && complete}
    {score === null ? <AppText variant="muted">{t("stats.log_1_10")}</AppText> : <>
      <SectionTitle label={t("stats.power_score")} />
      <View style={styles.row}>
        <AppText variant="display">{fmt(score)}</AppText>
        <AppText variant="semi">{t("stats.lv_" + level)}</AppText>
      </View>
      {lifts.map(({ L, best, s, lv }) => <View key={L.key} style={{ gap: 6 }}>
        <View style={styles.row}>
          <AppText variant="semi" style={{ flex: 1 }}>{L.label}</AppText>
          <AppText variant="eyebrow">{best ? t("stats.kg_val", { n: fmt(best) }) : "–"}</AppText>
          {lv !== undefined && <AppText variant="small">{t("stats.lv_" + lv)}</AppText>}
        </View>
        <View style={{ height: 6, backgroundColor: palette.line2 }}>
          <View style={{ height: 6, width: `${s ?? 0}%`, backgroundColor: palette.primary }} />
        </View>
      </View>)}
    </>}
  </>;
}
