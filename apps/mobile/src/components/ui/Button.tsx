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
import { CutBox } from "./CutBox";

export type IconName = React.ComponentProps<typeof Ionicons>["name"];
export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
export type ButtonSize = "sm" | "md" | "xl";

export interface ButtonProps {
  label: string;
  onPress?: PressableProps["onPress"];
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const HEIGHT = { sm: TOUCH, md: 46, xl: 62 } as const;
const TEXT = { sm: fontSize.chip, md: fontSize.body, xl: fontSize.xl } as const;

export function Button({
  label,
  onPress,
  variant = "secondary",
  size = "md",
  icon,
  disabled,
  style,
  accessibilityLabel,
}: ButtonProps) {
  const palette = usePalette();
  const primary = variant === "primary";
  const cutTR = size === "sm" ? cut.sm : size === "xl" || primary ? cut.lg : cut.md;
  const cutBL = size === "sm" ? 0 : cutTR;
  const color = primary
    ? palette.primaryText
    : variant === "danger"
      ? palette.danger
      : palette.text;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      style={[{ minHeight: HEIGHT[size] }, disabled && styles.disabled, style]}
    >
      {({ pressed }) => {
        const fill = primary
          ? pressed
            ? palette.accentPress
            : palette.primary
          : pressed
            ? palette.card3
            : variant === "quiet"
              ? "transparent"
              : palette.cardAlt;
        const stroke = primary ? fill : pressed ? palette.faint : palette.line2;
        return (
          <CutBox
            cutTR={cutTR}
            cutBL={cutBL}
            fill={fill}
            stroke={stroke}
            style={[
              styles.box,
              size === "sm" && styles.boxSm,
              pressed && styles.pressed,
            ]}
          >
            {icon ? <Ionicons name={icon} size={size === "xl" ? 22 : 18} color={color} /> : null}
            <Text style={[styles.label, { color, fontSize: TEXT[size] }]} numberOfLines={2}>
              {label}
            </Text>
          </CutBox>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  boxSm: { paddingHorizontal: space.md, paddingVertical: space.xs },
  pressed: { transform: [{ translateY: 1 }] },
  disabled: { opacity: 0.4 },
  label: { fontFamily: fonts.semi, textAlign: "center", flexShrink: 1 },
});
