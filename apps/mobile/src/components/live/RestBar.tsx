import React from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t } from "@spor-defteri/core/i18n";
import { useAppStore, useRest } from "../../store/AppStoreContext";
import { space } from "../../theme";
import { AppText, Button, Chip } from "../ui";
import { formatClock } from "./values";

const QUICK_RESTS = [60, 90, 120, 180];

interface RestBarProps {
  /** Ana düğme: kaydırılan alanın dışında, hep görünür. */
  children?: React.ReactNode;
  showPermission: boolean;
  onRequest: () => void;
}

export function RestBar({ children, showPermission, onRequest }: RestBarProps) {
  const { palette, startRest, adjustRest, stopRest } = useAppStore();
  const { restRemainingSec } = useRest();
  const { bottom } = useSafeAreaInsets();

  return (
    <View style={[styles.panel, {
      backgroundColor: palette.card,
      borderTopColor: palette.border,
      paddingBottom: Math.max(bottom, space.md),
    }]}>
      {children}
      {showPermission && restRemainingSec > 0 && (
        <Button variant="quiet" size="sm" icon="notifications-outline"
          label={t("mobile.notif_perm")} onPress={onRequest} />
      )}
      {restRemainingSec > 0 ? (
        <View style={styles.row}>
          <AppText variant="number" adjustsFontSizeToFit numberOfLines={1} style={styles.time}>
            {formatClock(restRemainingSec)}
          </AppText>
          <Chip label={t("html.timer_minus")} onPress={() => adjustRest(-15)} />
          <Chip label={t("html.timer_plus")} onPress={() => adjustRest(15)} />
          <Button size="sm" label={t("mobile.skip_rest")} onPress={stopRest} />
        </View>
      ) : (
        <View style={styles.row}>
          <AppText variant="eyebrow">{t("mobile.rest_label")}</AppText>
          {QUICK_RESTS.map(sec => (
            <Chip key={sec} label={`${sec} ${t("log.u_sec")}`} onPress={() => startRest(sec)} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: space.sm, borderTopWidth: 1, gap: space.xs },
  row: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center",
    justifyContent: "space-evenly", gap: space.xs,
  },
  time: { flexGrow: 1, flexBasis: 84, textAlign: "center" },
});
