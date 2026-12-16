import React from "react";
import { StyleSheet, View } from "react-native";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppStore } from "../../src/store/AppStoreContext";
import { MiniLiveBar } from "../../src/components/MiniLiveBar";

export default function TabsLayout() {
  const { palette, lang, state } = useAppStore();
  const insets = useSafeAreaInsets();
  const isTr = lang === "tr";
  const tabBarHeight = 56 + insets.bottom;

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <Tabs
        screenOptions={{
          headerStyle: { backgroundColor: palette.card },
          headerTintColor: palette.text,
          headerTitleStyle: { fontWeight: "700" },
          headerShadowVisible: false,
          sceneStyle: { backgroundColor: palette.bg },
          tabBarActiveTintColor: palette.primary,
          tabBarInactiveTintColor: palette.textMuted,
          tabBarStyle: {
            backgroundColor: palette.tabBar,
            borderTopColor: palette.border,
            height: tabBarHeight,
            paddingBottom: Math.max(insets.bottom, 6),
            paddingTop: 6,
          },
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: "600",
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: isTr ? "Defter" : "Log",
            tabBarIcon: ({ color, size }) => (
              <Ionicons
                name="barbell-outline"
                size={size}
                color={typeof color === "string" ? color : palette.textMuted}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="history"
          options={{
            title: isTr ? "Takvim" : "Calendar",
            tabBarIcon: ({ color, size }) => (
              <Ionicons
                name="calendar-outline"
                size={size}
                color={typeof color === "string" ? color : palette.textMuted}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: isTr ? "Ayarlar" : "Settings",
            tabBarIcon: ({ color, size }) => (
              <Ionicons
                name="settings-outline"
                size={size}
                color={typeof color === "string" ? color : palette.textMuted}
              />
            ),
          }}
        />
      </Tabs>

      {state.live && (
        <View
          pointerEvents="box-none"
          style={[styles.miniBarWrap, { bottom: tabBarHeight }]}
        >
          <MiniLiveBar />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  miniBarWrap: {
    position: "absolute",
    left: 0,
    right: 0,
  },
});
