import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter, type Href } from "expo-router";
import { t } from "@spor-defteri/core/i18n";
import { useAppStore, useRest } from "../store/AppStoreContext";
import type { LiveSession } from "../store/f1Actions";
import { fontSize, space, TOUCH } from "../theme";
import { AppText } from "./ui";

function formatClock(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function MiniLiveBar() {
  const { state, palette } = useAppStore();
  const { restRemainingSec } = useRest();
  const router = useRouter();
  const live = state.live as LiveSession | null;
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!live?.start) {
      setElapsedSec(0);
      return;
    }
    const update = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - live.start) / 1000)));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [live?.start]);

  if (!live) return null;

  const activeItem = live.items?.[live.idx] ?? live.items?.[0];
  const label = activeItem?.ex || t("mobile.live_workout");

  return (
    <Pressable
      onPress={() => router.push("/live" as Href)}
      accessibilityRole="button"
      accessibilityLabel={t("mobile.resume_workout")}
      style={({ pressed }) => [
        styles.bar,
        {
          backgroundColor: pressed ? palette.cardAlt : palette.card,
          borderColor: palette.border,
        },
      ]}
    >
      <View style={styles.left}>
        <View style={[styles.dot, { backgroundColor: palette.danger }]} />
        <AppText variant="number" style={styles.clock}>
          {formatClock(elapsedSec)}
        </AppText>
        <AppText variant="semi" style={styles.exName} numberOfLines={1}>
          {label}
        </AppText>
      </View>

      <View style={styles.right}>
        {restRemainingSec > 0 && (
          <View
            style={[
              styles.restBadge,
              { backgroundColor: palette.cardAlt, borderColor: palette.line2 },
            ]}
          >
            <Ionicons name="timer-outline" size={14} color={palette.textMuted} />
            <AppText
              variant="eyebrow"
              style={[styles.restText, { color: palette.text }]}
            >
              {formatClock(restRemainingSec)}
            </AppText>
          </View>
        )}
        <Ionicons name="chevron-up" size={18} color={palette.textMuted} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: TOUCH,
    marginHorizontal: space.md,
    marginBottom: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderWidth: 1,
    gap: space.sm,
  },
  left: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  clock: {
    fontSize: 22,
    lineHeight: 26,
  },
  exName: {
    flex: 1,
    fontSize: fontSize.small,
  },
  right: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
  },
  restBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderWidth: 1,
  },
  restText: {
    fontSize: fontSize.caption,
    fontVariant: ["tabular-nums"],
  },
});
