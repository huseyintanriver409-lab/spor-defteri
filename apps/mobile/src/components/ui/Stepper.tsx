import React, { useEffect, useRef, useState } from "react";
import {
  Keyboard,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { usePalette } from "../../store/AppStoreContext";
import { fonts, fontSize, radius, TOUCH } from "../../theme";
import { AppText } from "./AppText";

export interface StepperProps {
  /** Değerin altında görünür (ör. "kg", "tekrar"). */
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  onCommit?: () => void;
  onStep: (direction: -1 | 1) => void;
  keyboardType?: KeyboardTypeOptions;
  /** Ekran okuyucu metinleri; verilmezse "label −" / "label +". */
  decrementLabel?: string;
  incrementLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Stepper({
  label,
  value,
  onChangeText,
  onCommit,
  onStep,
  keyboardType = "decimal-pad",
  decrementLabel,
  incrementLabel,
  style,
}: StepperProps) {
  const palette = usePalette();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);

  // Klavye geri tuşuyla kapanınca alan odakta kalıyor; bırakılsın ki sayfa yine kaysın.
  useEffect(() => {
    if (!focused) return;
    const sub = Keyboard.addListener("keyboardDidHide", () => input.current?.blur());
    return () => sub.remove();
  }, [focused]);

  // İki stepper yan yanayken uzun değerler (102.5) sığsın diye küçülür.
  const valueSize = value.length <= 3 ? fontSize.stepper : value.length === 4 ? 32 : 26;

  const button = (direction: -1 | 1, a11y: string) => (
    <Pressable
      onPress={() => onStep(direction)}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed ? palette.card3 : palette.cardAlt },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={direction < 0 ? "remove" : "add"} size={22} color={palette.text} />
    </Pressable>
  );

  return (
    <View
      style={[styles.box, { backgroundColor: palette.card, borderColor: palette.border }, style]}
    >
      {button(-1, decrementLabel ?? `${label} −`)}
      {/* Android'de taşan TextInput kaydırma hareketini yutar; odakta değilken dokunuş sayfaya kalır. */}
      <Pressable accessible={false} style={styles.middle} onPress={() => input.current?.focus()}>
        {/* collapsable: pointerEvents değişince kutu düzleştirilirse alan yeniden bağlanır, odak ilk alana kaçar. */}
        <View collapsable={false} pointerEvents={focused ? "auto" : "none"}>
          <TextInput
            ref={input}
            value={value}
            onChangeText={onChangeText}
            onFocus={() => setFocused(true)}
            onBlur={() => { setFocused(false); onCommit?.(); }}
            onSubmitEditing={onCommit}
            keyboardType={keyboardType}
            selectTextOnFocus
            accessibilityLabel={label}
            selectionColor={palette.accentLine}
            cursorColor={palette.primary}
            style={[styles.input, { color: palette.text, fontSize: valueSize }]}
          />
        </View>
        <AppText variant="eyebrow" style={styles.unit} numberOfLines={1}>
          {label}
        </AppText>
      </Pressable>
      {button(1, incrementLabel ?? `${label} +`)}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 104,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  button: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  pressed: { transform: [{ translateY: 1 }] },
  middle: { flex: 1, minWidth: 0, alignItems: "stretch" },
  input: {
    height: 50,
    padding: 0,
    textAlign: "center",
    fontFamily: fonts.display,
    fontVariant: ["tabular-nums"],
  },
  unit: { textAlign: "center", fontSize: fontSize.caption },
});
