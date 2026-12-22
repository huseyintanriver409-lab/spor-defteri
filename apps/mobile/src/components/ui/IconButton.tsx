import React from "react";
import {
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { usePalette } from "../../store/AppStoreContext";
import { TOUCH } from "../../theme";
import type { IconName } from "./Button";

export interface IconButtonProps {
  icon: IconName;
  accessibilityLabel: string;
  onPress?: PressableProps["onPress"];
  /** Varsayılan: soluk yazı rengi. */
  color?: string;
  iconSize?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  color,
  iconSize = 20,
  disabled,
  style,
}: IconButtonProps) {
  const palette = usePalette();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.box,
        pressed && { backgroundColor: palette.cardAlt },
        disabled && styles.disabled,
        style,
      ]}
    >
      <Ionicons name={icon} size={iconSize} color={color ?? palette.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.4 },
});
