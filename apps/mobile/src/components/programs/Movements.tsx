import React from "react";
import { View } from "react-native";
import { AppText } from "../ui";
import { ssLabels, type ProgramDraftItem } from "../../store/programActions";
import { space } from "../../theme";

export function Movements({ items }: { items: ProgramDraftItem[] }) {
  const labels = ssLabels(items);
  return items.map(({ ex, sets, reps }, i) => (
    <View key={i} style={{ flexDirection: "row", gap: space.sm, alignItems: "baseline" }}>
      {!!labels[i] && <AppText variant="semi">{labels[i]}</AppText>}
      <AppText style={{ flex: 1 }}>{ex}</AppText>
      <AppText variant="muted" style={{ maxWidth: "45%" }}>
        {reps ? `${sets} × ${reps}` : sets}
      </AppText>
    </View>
  ));
}
