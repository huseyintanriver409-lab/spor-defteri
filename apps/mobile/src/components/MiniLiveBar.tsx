import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import { useAppStore } from "../store/AppStoreContext";
import type { LiveSession } from "../store/f1Actions";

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
  const { state, palette, restRemainingSec, lang } = useAppStore();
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
  const label =
    activeItem?.ex || (lang === "tr" ? "Canlı Antrenman" : "Live Workout");

  return (
    <Pressable
      onPress={() => router.push("/live" as Href)}
      style={[
        styles.bar,
        {
          backgroundColor: palette.primary,
          borderColor: palette.border,
        },
      ]}
    >
      <View style={styles.left}>
        <View style={[styles.dot, { backgroundColor: palette.success }]} />
        <Text style={styles.clock}>{formatClock(elapsedSec)}</Text>
        <Text style={styles.exName} numberOfLines={1}>
          {label}
        </Text>
      </View>

      <View style={styles.right}>
        {restRemainingSec > 0 && (
          <View style={styles.restBadge}>
            <Ionicons name="timer-outline" size={13} color="#FFFFFF" />
            <Text style={styles.restText}>{formatClock(restRemainingSec)}</Text>
          </View>
        )}
        <Ionicons name="chevron-up" size={18} color="#FFFFFF" />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 12,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
    elevation: 4,
    shadowColor: "#000000",
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  left: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  clock: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  exName: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  right: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  restBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.28)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  restText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
