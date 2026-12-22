import React from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { usePalette } from "../../store/AppStoreContext";
import { cut, fonts, fontSize, space, TOUCH } from "../../theme";
import type { IconName } from "./Button";
import { CutBox } from "./CutBox";

/**
 * Seçiliyken görünüm: neutral = krem zemin/koyu yazı (genel filtre),
 * accent = soft kırmızı (set çipi), warn = ısınma, danger = tükeniş.
 */
export type ChipTone = "neutral" | "accent" | "warn" | "danger";

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: PressableProps["onPress"];
  onLongPress?: PressableProps["onLongPress"];
  tone?: ChipTone;
  icon?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function Chip({
  label,
  selected = false,
  onPress,
  onLongPress,
  tone = "neutral",
  icon,
  disabled,
  style,
  accessibilityLabel,
}: ChipProps) {
  const palette = usePalette();
  const on = {
    neutral: { fill: palette.text, stroke: palette.text, color: palette.bg },
    accent: { fill: palette.soft, stroke: palette.accentLine, color: palette.primary },
    warn: { fill: palette.warnSoft, stroke: "transparent", color: palette.warning },
    danger: { fill: palette.dangerSoft, stroke: "transparent", color: palette.danger },
  }[tone];
  const look = selected
    ? on
    : { fill: "transparent", stroke: palette.line2, color: palette.textMuted };
  const flatStyle = style ? StyleSheet.flatten(style) : undefined;
  let pressableStyle: StyleProp<ViewStyle> = style;
  let boxPadding: ViewStyle | undefined;
  if (flatStyle && flatStyle.paddingHorizontal !== undefined) {
    const { paddingHorizontal, ...rest } = flatStyle;
    pressableStyle = rest;
    boxPadding = { paddingHorizontal };
  }

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled: !!disabled }}
      style={[styles.touch, disabled && styles.disabled, pressableStyle]}
    >
      {({ pressed }) => (
        <CutBox
          cutTR={selected ? cut.sm : 0}
          fill={look.fill}
          stroke={look.stroke}
          style={[styles.box, boxPadding, pressed && styles.pressed]}
        >
          {icon ? <Ionicons name={icon} size={15} color={look.color} /> : null}
          <Text style={[styles.label, { color: look.color }]} numberOfLines={1}>
            {label}
          </Text>
        </CutBox>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touch: { minHeight: TOUCH, minWidth: TOUCH },
  box: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: space.md,
  },
  pressed: { transform: [{ translateY: 1 }] },
  disabled: { opacity: 0.4 },
  label: { fontFamily: fonts.semi, fontSize: fontSize.chip },
});
