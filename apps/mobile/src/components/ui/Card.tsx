import React from "react";
import { StyleSheet, View, type ViewProps } from "react-native";
import { usePalette } from "../../store/AppStoreContext";
import { radius, space } from "../../theme";

/** Web .card karşılığı. Kart içine kart koyma. */
export function Card({ style, ...rest }: ViewProps) {
  const palette = usePalette();
  return (
    <View
      {...rest}
      style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }, style]}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.lg,
    marginBottom: space.md,
  },
});
