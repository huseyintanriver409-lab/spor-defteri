import React from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { t } from "@spor-defteri/core/i18n";
import { targetSets } from "@spor-defteri/core/session-load";
import { usePalette } from "../../store/AppStoreContext";
import type { LiveSession } from "../../store/f1Actions";
import { cut, space, TOUCH } from "../../theme";
import { AppText, Button, CutBox } from "../ui";

interface StripProps {
  live: LiveSession;
  doneByEx: ReadonlyMap<string, number>;
  onSelect: (index: number) => void;
  onAdd: () => void;
}

export function ExerciseStrip({ live, doneByEx, onSelect, onAdd }: StripProps) {
  const palette = usePalette();
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always" contentContainerStyle={styles.strip}>
        {live.items.map((item, index) => {
          const done = doneByEx.get(item.ex) ?? 0;
          const target = targetSets(item);
          const selected = index === live.idx;
          return (
            <Pressable key={`${item.ex}-${index}`} onPress={() => onSelect(index)}
              accessibilityRole="button" accessibilityState={{ selected }}>
              <CutBox style={styles.item} cutTR={selected ? cut.sm : 0}
                fill={selected ? palette.soft : "transparent"}
                stroke={selected ? palette.accentLine : palette.line2}>
                {done >= target && (
                  <Ionicons name="checkmark-circle" size={16} color={palette.success} />
                )}
                <AppText variant="eyebrow" numberOfLines={1}
                  style={[styles.name, { color: selected ? palette.primary : palette.text }]}>
                  {item.ex}
                </AppText>
                <AppText variant="eyebrow">{done}/{target}</AppText>
              </CutBox>
            </Pressable>
          );
        })}
        <Button size="sm" icon="add" label={t("programs.ex_aria")} onPress={onAdd} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: space.lg, gap: space.sm },
  item: {
    flexDirection: "row", alignItems: "center", gap: space.sm,
    paddingHorizontal: space.md, minHeight: TOUCH,
  },
  name: { maxWidth: 200 },
});
