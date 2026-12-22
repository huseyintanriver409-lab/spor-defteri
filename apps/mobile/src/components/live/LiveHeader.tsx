import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { t } from "@spor-defteri/core/i18n";
import { space } from "../../theme";
import { AppText, Button, IconButton } from "../ui";
import { formatClock } from "./values";

function ElapsedClock({ start }: { start: number }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!start) {
      setSeconds(0);
      return;
    }
    const tick = () => setSeconds(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [start]);

  return (
    <AppText variant="number" numberOfLines={1} adjustsFontSizeToFit style={styles.clock}>
      {formatClock(seconds)}
    </AppText>
  );
}

interface HeaderProps {
  start: number;
  allDone: boolean;
  onMinimize: () => void;
  onFinish: () => void;
}

export function LiveHeader({ start, allDone, onMinimize, onFinish }: HeaderProps) {
  return (
    <View style={styles.row}>
      <IconButton icon="chevron-down" iconSize={24}
        accessibilityLabel={t("html.minimize_title")} onPress={onMinimize} />
      <ElapsedClock start={start} />
      <Button size="sm" icon="checkmark" label={t("live.finish")}
        variant={allDone ? "primary" : "secondary"} onPress={onFinish} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", padding: space.sm, gap: space.sm },
  clock: { flex: 1, textAlign: "center" },
});
