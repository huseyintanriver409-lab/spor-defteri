import React from "react";
import { ScrollView, View } from "react-native";
import { Stack } from "expo-router";
import { EQUIPMENT_IDS } from "@spor-defteri/core/equipment";
import { t } from "@spor-defteri/core/i18n";
import { useAppStore } from "../src/store/AppStoreContext";
import { toggle } from "../src/store/profileActions";
import { Chip } from "../src/components/ui";
import { space } from "../src/theme";

export default function Equipment() {
  const { state, updateState } = useAppStore();
  return <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 92 }}>
    <Stack.Screen options={{ title: t("profile.equipment") }} />
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
      <Chip label={t("equipment.all")} tone="accent" selected={!state.prefs.equip.length}
        onPress={() => updateState(s => { s.prefs.equip = []; })} />
      {EQUIPMENT_IDS.map(id => <Chip key={id} label={t("equipment." + id)} tone="accent"
        selected={state.prefs.equip.includes(id)} onPress={() => updateState(s => {
          s.prefs.equip = toggle(s.prefs.equip, id);
        })} />)}
    </View>
  </ScrollView>;
}
