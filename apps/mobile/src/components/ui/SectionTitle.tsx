import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { usePalette } from "../../store/AppStoreContext";
import { space } from "../../theme";
import { AppText } from "./AppText";

export interface SectionTitleProps {
  label: string;
  /** Çizginin sağındaki isteğe bağlı eylem. */
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function SectionTitle({ label, right, style }: SectionTitleProps) {
  const palette = usePalette();
  return (
    <View style={[styles.row, style]}>
      <AppText variant="eyebrow" accessibilityRole="header">
        {label}
      </AppText>
      <View style={[styles.line, { backgroundColor: palette.border }]} />
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginTop: 22,
    marginBottom: 10,
    marginHorizontal: 2,
  },
  line: { flex: 1, height: 1 },
});
