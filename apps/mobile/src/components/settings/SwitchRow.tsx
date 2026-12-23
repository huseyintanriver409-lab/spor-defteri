import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from "react-native";
import { t } from "@spor-defteri/core/i18n";
import { usePalette } from "../../store/AppStoreContext";
import { space, TOUCH } from "../../theme";
import { AppText } from "../ui";

export interface SwitchRowProps {
  title: string;
  error?: string;
  value: boolean;
  connected: boolean;
  busy: boolean;
  onToggle: (on: boolean) => void;
}

/** Ekran okuyucuda tek odak: satır anahtarın kendisidir, içindeki Switch gizlenir. */
export function SwitchRow({ title, error, value, connected, busy, onToggle }: SwitchRowProps) {
  const palette = usePalette();
  const disabled = !connected || busy;
  return (
    <Pressable
      accessible
      accessibilityRole="switch"
      accessibilityLabel={error ? `${title}, ${error}` : title}
      accessibilityState={{ checked: value, disabled, busy }}
      disabled={disabled}
      onPress={() => onToggle(!value)}
      style={({ pressed }) => [
        styles.row,
        { borderTopColor: palette.border },
        pressed && { backgroundColor: palette.cardAlt },
      ]}
    >
      <View style={styles.text}>
        <AppText variant="semi">{title}</AppText>
        {error ? (
          <AppText variant="small" style={{ color: palette.textMuted }}>
            {error}
          </AppText>
        ) : null}
      </View>
      <View style={styles.right} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {busy ? (
          <ActivityIndicator color={palette.textMuted} size="small" accessibilityLabel={t("cloud.syncing")} />
        ) : null}
        <Switch
          accessible={false}
          value={value}
          onValueChange={onToggle}
          disabled={disabled}
          thumbColor={palette.text}
          trackColor={{ false: palette.border, true: palette.primary }}
        />
      </View>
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
    borderTopWidth: 1,
  },
  text: { flex: 1, minWidth: 0 },
  right: { flexDirection: "row", alignItems: "center", gap: space.sm },
});
