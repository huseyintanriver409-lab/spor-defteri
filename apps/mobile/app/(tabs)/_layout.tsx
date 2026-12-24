import React from "react";
import { StyleSheet, View } from "react-native";
import { Tabs } from "expo-router";
import { t } from "@spor-defteri/core/i18n";
import { fonts } from "../../src/theme";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppStore } from "../../src/store/AppStoreContext";
import { MiniLiveBar } from "../../src/components/MiniLiveBar";

export default function TabsLayout() {
  const { palette, state } = useAppStore();
  const insets = useSafeAreaInsets();
  const tabBarHeight = 56 + insets.bottom;

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <Tabs
        screenOptions={{
          headerStyle: { backgroundColor: palette.card },
          headerTintColor: palette.text,
          headerTitleStyle: { fontFamily: fonts.display },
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
            fontFamily: fonts.display,
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: t("mhome.home"),
            tabBarIcon: ({ color, size }) => (
              <Ionicons
                name="home-outline"
                size={size}
                color={typeof color === "string" ? color : palette.textMuted}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="programs"
          options={{
            title: t("html.nav_train"),
            freezeOnBlur: true,
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="barbell-outline" size={size}
                color={typeof color === "string" ? color : palette.textMuted} />
            ),
          }}
        />
        <Tabs.Screen
          name="history"
          options={{
            title: t("html.nav_history"),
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
          name="progress"
          options={{
            title: t("html.nav_progress"),
            freezeOnBlur: true,
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="trending-up-outline" size={size} color={typeof color === "string" ? color : palette.textMuted} />
            ),
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: t("html.nav_profile"),
            tabBarIcon: ({ color, size }) => (
              <Ionicons
                name="person-outline"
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
