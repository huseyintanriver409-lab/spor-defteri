import React from "react";
import {
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { usePalette } from "../../store/AppStoreContext";
import { space, TOUCH } from "../../theme";
import { AppText } from "./AppText";

export interface ListRowProps {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onPress?: PressableProps["onPress"];
  onLongPress?: PressableProps["onLongPress"];
  /** Üstte ayırıcı çizgi; listenin ilk satırında false ver. */
  divider?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function ListRow({
  title,
  subtitle,
  right,
  onPress,
  onLongPress,
  divider = true,
  style,
  accessibilityLabel,
}: ListRowProps) {
  const palette = usePalette();
  const tappable = !!(onPress || onLongPress);
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={!tappable}
      accessibilityRole={tappable ? "button" : undefined}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.row,
        divider && { borderTopWidth: 1, borderTopColor: palette.border },
        pressed && { backgroundColor: palette.cardAlt },
        style,
      ]}
    >
      <View style={styles.text}>
        <AppText variant="semi">{title}</AppText>
        {subtitle ? (
          <AppText variant="small" style={{ color: palette.textMuted }}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: TOUCH,
    paddingVertical: space.md,
  },
  text: { flex: 1, minWidth: 0 },
});
