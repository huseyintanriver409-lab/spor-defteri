import React from "react";
import { View } from "react-native";
import { bodyModel } from "@spor-defteri/core/body-model";
import { t } from "@spor-defteri/core/i18n";
import { useAppStore } from "../../store/AppStoreContext";
import { weeklyTiers } from "../../store/progressStats";
import { space } from "../../theme";
import { BodyLegend, BodyMap, paintedTiers } from "../body";
import { AppText } from "../ui";

type Week = { load: Record<string, number>; averaged: boolean; perWeek?: number };

export function WeeklyMap({ week }: { week: Week | null }) {
  const { state, palette, lang } = useAppStore();
  if (!week || !Object.keys(week.load).length) return null;
  const { load, averaged, perWeek } = week;
  const sex = bodyModel(state.prefs, state.profile.sex);
  const tiers = weeklyTiers(load);
  return (
    <View>
      <AppText variant="semi" style={{ marginBottom: space.sm }}>
        {t(averaged ? "muscles.weekly_average" : "muscles.weekly")}
        {perWeek ? " · " + t("muscles.per_week", { n: perWeek }) : ""}
      </AppText>
      <BodyMap small lang={lang} sex={sex} tiers={tiers} palette={palette} />
      <BodyLegend kind="session" paintedTiers={paintedTiers(sex, tiers)} palette={palette} />
    </View>
  );
}
