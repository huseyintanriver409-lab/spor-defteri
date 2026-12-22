import React from "react";
import { StyleSheet, View } from "react-native";
import { t } from "@spor-defteri/core/i18n";
import type { WorkSet } from "@spor-defteri/core/training";
import { usePalette } from "../../store/AppStoreContext";
import { space } from "../../theme";
import { AppText, IconButton, SectionTitle } from "../ui";

function setValue(set: WorkSet) {
  const kg = t("log.u_kg");
  if (set.sec != null && Number(set.sec) > 0) {
    const weight = set.w ? `${set.w} ${kg} · ` : "";
    return `${weight}${set.sec} ${t("log.u_sec")}`;
  }
  return `${set.w ?? 0} ${kg} × ${set.r ?? 0}`;
}

interface LoggedProps {
  sets: WorkSet[];
  entryId: string;
  onDelete: (id: string, index: number) => void;
}

export function LoggedSets({ sets, entryId, onDelete }: LoggedProps) {
  const palette = usePalette();
  return (
    <View>
      <SectionTitle label={t("mobile.logged_sets")} />
      {sets.map((set, index) => (
        <View key={index} style={[styles.row, { borderBottomColor: palette.border }]}>
          <AppText variant="eyebrow">#{index + 1}</AppText>
          <View style={styles.values}>
            <AppText variant="semi">{setValue(set)}</AppText>
            {set.rir != null && set.rir !== "" && (
              <AppText variant="eyebrow">{t("live.rir")} {set.rir}</AppText>
            )}
            {set.t === "w" && <AppText variant="small">{t("mobile.badge_warmup")}</AppText>}
            {set.t === "d" && <AppText variant="small">{t("mobile.badge_drop")}</AppText>}
            {set.t === "f" && <AppText variant="small">{t("mobile.badge_failure")}</AppText>}
          </View>
          <IconButton icon="trash-outline" color={palette.danger}
            accessibilityLabel={`${t("log.delete_set")} #${index + 1}`}
            onPress={() => onDelete(entryId, index)} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.md, borderBottomWidth: 1 },
  values: { flex: 1, flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.sm },
});
