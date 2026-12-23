import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { t } from "@spor-defteri/core/i18n";
import { useCloud, useCloudStatus } from "../../cloud/CloudContext";
import { bindNotita, confirmWith, syncLine } from "../../cloud/runtime";
import { useAppStore } from "../../store/AppStoreContext";
import { space } from "../../theme";
import { useFocusedNow } from "../progress/useFocusedNow";
import { showAlert } from "../showAlert";
import { AppText, Button, Card, SectionTitle } from "../ui";
import { SwitchRow } from "./SwitchRow";

export function SyncCard() {
  const { state, palette } = useAppStore();
  const { engine } = useCloud();
  const status = useCloudStatus();
  const focused = useFocusedNow();
  const [binding, setBinding] = useState(false);

  const { device, busy } = status;
  // "az önce" odak anından eski bir değere göre hesaplanmasın
  const line = syncLine(status, Math.max(focused, device.last));
  const account = device.on ? device.account?.email || device.account?.name : "";
  const calendar = status.calendarTarget ?? (state.gcal.log || state.gcal.plan);

  const toggleNotita = (on: boolean) => {
    if (!on) {
      void engine.disableNotita();
      return;
    }
    setBinding(true);
    void bindNotita(engine, confirmWith(showAlert, "Notita")).finally(() => setBinding(false));
  };
  const toggleCalendar = (on: boolean) => void engine.setCalendar(on);

  const confirmDisconnect = () =>
    showAlert(t("cloud.sheet_title"), t("cloud.disconnect_q"), [
      { text: t("cloud.cancel"), style: "cancel" },
      { text: t("cloud.disconnect_btn"), style: "destructive", onPress: () => void engine.disconnect() },
    ]);

  return (
    <>
      <SectionTitle label={t("cloud.sheet_title")} style={styles.section} />
      <Card style={styles.card}>
        <View style={styles.block}>
          <View>
            {account ? (
              <AppText variant="semi" numberOfLines={1}>{account}</AppText>
            ) : null}
            <AppText
              variant="small"
              accessibilityLiveRegion="polite"
              style={{ color: line.error ? palette.danger : palette.textMuted }}
            >
              {line.text}
            </AppText>
          </View>
          <Button
            label={device.on ? t("cloud.sync_now") : t("cloud.connect_google")}
            variant="primary"
            disabled={busy}
            onPress={() => void (device.on ? engine.syncNow() : engine.connect())}
          />
          {device.on ? (
            <Button label={t("cloud.disconnect_btn")} variant="quiet" size="sm" onPress={confirmDisconnect} />
          ) : null}
        </View>

        <SwitchRow
          title="Notita"
          error={status.notita?.message}
          value={device.on && (binding || device.notita.on)}
          connected={device.on}
          busy={binding}
          onToggle={toggleNotita}
        />
        <SwitchRow
          title={t("html.cal_title")}
          error={status.calendar?.message}
          value={device.on && calendar}
          connected={device.on}
          busy={status.calendarTarget !== null}
          onToggle={toggleCalendar}
        />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: space.sm },
  card: { paddingBottom: space.xs },
  block: { gap: space.sm, paddingBottom: space.sm },
});
