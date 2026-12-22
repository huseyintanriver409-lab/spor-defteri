import React, { useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t } from "@spor-defteri/core/i18n";
import { PROGRAMS, type ProgramDef } from "@spor-defteri/core/programs";
import { programVisible } from "@spor-defteri/core/yoga";
import { exerciseGroup } from "../src/store/f1Actions";
import { useAppStore } from "../src/store/AppStoreContext";
import { createTapGuard } from "../src/store/tapGuard";
import { AppText } from "../src/components/ui";
import { space } from "../src/theme";

function tags(p: ProgramDef) {
  const levels = { yeni: t("presets.level_new"), orta: t("presets.level_mid"), ileri: t("presets.level_adv") };
  const equipment = { salon: t("presets.equip_gym"), ev: t("presets.equip_home"), yok: t("presets.equip_none") };
  return [...p.levels.map(level => levels[level]), equipment[p.equip], t("presets.days_per_week", { days: p.days.join(" / ") })];
}

export default function ProgramLibrary() {
  const { state, lang, palette, ready } = useAppStore();
  const insets = useSafeAreaInsets();
  const [allowOpenPreset] = useState(() => createTapGuard());
  const catalog = useMemo(() => PROGRAMS.map(p => ({
    id: p.id, name: p.name, short: p.short, tags: tags(p),
    items: p.sessions.flatMap(session => session.items.map(([ex]) => ({ ex }))),
  })), [lang]);
  const programs = useMemo(() => {
    const pref = state.prefs?.focus;
    const focus = pref === "lift" || pref === "yoga" ? pref : "both";
    const groupOf = (ex: string) => exerciseGroup(state, ex);
    return catalog.filter(p =>
      focus === "yoga"
        ? !programVisible("lift", p.items, groupOf)
        : programVisible(focus, p.items, groupOf),
    );
  }, [catalog, state]);

  if (!ready) return null;
  return (
    <FlatList data={programs} keyExtractor={item => item.id}
      contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.lg }}
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button"
          onPress={() => {
            if (!allowOpenPreset()) return;
            router.push({ pathname: "/program-preset", params: { id: item.id } });
          }}
          style={({ pressed }) => ({
            backgroundColor: pressed ? palette.cardAlt : palette.card, padding: space.lg,
            marginBottom: space.md, gap: space.sm, borderWidth: 1, borderColor: palette.border,
          })}>
          <AppText variant="title">{item.name}</AppText>
          <AppText variant="muted">{item.short}</AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
            {item.tags.map(label => (
              <AppText key={label} variant="small" style={{
                borderWidth: 1, borderColor: palette.line2, paddingHorizontal: space.sm, paddingVertical: space.xs,
              }}>{label}</AppText>
            ))}
          </View>
        </Pressable>
      )} />
  );
}
