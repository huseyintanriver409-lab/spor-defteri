import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { t } from "@spor-defteri/core/i18n";
import { FATIGUE_TIERS } from "@spor-defteri/core/musclemap";
import { sessionTierRange, visibleSessionTiers } from "@spor-defteri/core/session-legend";
import { fonts, space, type Palette } from "../../theme";
import { bodyColors } from "./geometry";

export interface BodyLegendProps {
  kind: "session" | "fatigue";
  paintedTiers: ReadonlySet<string>;
  palette: Palette;
}

export function BodyLegend({ kind, paintedTiers, palette }: BodyLegendProps) {
  const colors = bodyColors(palette);
  const items = kind === "session"
    ? visibleSessionTiers(paintedTiers).map(id => ({
        tier: "g-" + id, label: id === "hasar" ? t("muscles.session_stretch") : sessionTierRange(id),
      }))
    : FATIGUE_TIERS.filter(([id]) => paintedTiers.has(id)).map(([tier, label]) => ({ tier, label }));
  if (!items.length) return null;
  return (
    <View style={styles.legend}>
      {items.map(({ tier, label }) => (
        <View key={tier} style={styles.item}>
          <View style={[styles.dot, { backgroundColor: colors[tier] }]} />
          <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: "row", flexWrap: "wrap", rowGap: space.sm, columnGap: space.md, marginTop: space.md },
  item: { flexDirection: "row", alignItems: "center", gap: 7, maxWidth: "100%" },
  dot: { width: 10, height: 10 },
  label: { fontSize: 12.5, fontFamily: fonts.semi, flexShrink: 1 },
});
