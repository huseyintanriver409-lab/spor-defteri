import React, { useState } from "react";
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { usePalette } from "../../store/AppStoreContext";
import { fonts, fontSize, radius, space } from "../../theme";
import { AppText } from "./AppText";

export interface InputProps extends TextInputProps {
  label?: string;
  ref?: React.Ref<React.ComponentRef<typeof TextInput>>;
}

/** Web input karşılığı. `style` yalnız metin kutusuna uygulanır. */
export function Input({ label, style, onFocus, onBlur, ...rest }: InputProps) {
  const palette = usePalette();
  const [focused, setFocused] = useState(false);
  const input = (
    <TextInput
      placeholderTextColor={palette.textMuted}
      selectionColor={palette.accentLine}
      cursorColor={palette.primary}
      accessibilityLabel={label}
      {...rest}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[
        styles.input,
        {
          color: palette.text,
          backgroundColor: focused ? palette.card : palette.cardAlt,
          borderColor: focused ? palette.primary : "transparent",
        },
        style,
      ]}
    />
  );
  if (!label) return input;
  return (
    <View style={styles.field}>
      <AppText variant="eyebrow">{label}</AppText>
      {input}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontFamily: fonts.body,
    fontSize: fontSize.input,
  },
});
