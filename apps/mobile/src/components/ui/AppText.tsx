import React from "react";
import { StyleSheet, Text, type TextProps } from "react-native";
import { usePalette } from "../../store/AppStoreContext";
import { fonts, fontSize } from "../../theme";

export type AppTextVariant =
  | "body"
  | "semi"
  | "muted"
  | "small"
  | "eyebrow"
  | "title"
  | "display"
  | "number";

export interface AppTextProps extends TextProps {
  variant?: AppTextVariant;
}

export function AppText({ variant = "body", style, ...rest }: AppTextProps) {
  const palette = usePalette();
  const muted = variant === "muted" || variant === "eyebrow";
  return (
    <Text
      {...rest}
      style={[
        styles[variant],
        { color: muted ? palette.textMuted : palette.text },
        style,
        styles.noFakeBold,
      ]}
    />
  );
}

// Satır yükseklikleri Ğ, İ kırpılmayacak kadar geniş tutuldu.
const styles = StyleSheet.create({
  body: { fontFamily: fonts.body, fontSize: fontSize.body, lineHeight: 22 },
  semi: { fontFamily: fonts.semi, fontSize: fontSize.body, lineHeight: 22 },
  muted: { fontFamily: fonts.body, fontSize: fontSize.body, lineHeight: 22 },
  small: { fontFamily: fonts.body, fontSize: fontSize.small, lineHeight: 18 },
  eyebrow: { fontFamily: fonts.semi, fontSize: fontSize.small, lineHeight: 18 },
  title: { fontFamily: fonts.display, fontSize: fontSize.title, lineHeight: 34 },
  display: { fontFamily: fonts.display, fontSize: fontSize.display, lineHeight: 46 },
  number: {
    fontFamily: fonts.display,
    fontSize: fontSize.number,
    lineHeight: 41,
    fontVariant: ["tabular-nums"],
  },
  noFakeBold: { fontWeight: "normal" },
});
