import React, { useCallback, useState } from "react";
import { Stack } from "expo-router";
import { t } from "@spor-defteri/core/i18n";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppStoreProvider, useAppStore } from "../src/store/AppStoreContext";
import { CloudProvider } from "../src/cloud/CloudContext";
import { Intro } from "../src/components/Intro";
import { fonts } from "../src/theme";

// Açılış ekranı, animasyon (Intro) aynı görüntüyle hazır olana dek kalır
void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 0 });

const FONT_ASSETS = {
  [fonts.body]: require("../assets/fonts/Archivo-Regular.ttf"),
  [fonts.semi]: require("../assets/fonts/Archivo-SemiBold.ttf"),
  [fonts.display]: require("../assets/fonts/Archivo-Display.ttf"),
};

function RootNavigator() {
  const { palette, ready, state } = useAppStore();
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const [intro, setIntro] = useState(true);
  const endIntro = useCallback(() => setIntro(false), []);

  // Yükleme başarısız olursa sistem fontuyla devam edilir.
  if (!fontsLoaded && !fontError) return null;

  return (
    <>
      <StatusBar style={intro || palette.isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.card },
          headerTintColor: palette.text,
          headerTitleStyle: { fontFamily: fonts.display, fontSize: 20 },
          contentStyle: { backgroundColor: palette.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="program-edit" options={{ title: t("programs.new_program") }} />
        <Stack.Screen name="program-library" options={{ title: t("presets.ready_programs") }} />
        <Stack.Screen name="program-preset" options={{ title: t("presets.detail") }} />
        <Stack.Screen
          name="live"
          options={{
            presentation: "fullScreenModal",
            headerShown: false,
            gestureEnabled: false,
          }}
        />
        <Stack.Screen
          name="f0-smoke"
          options={{ title: t("mobile.f0_title") }}
        />
      </Stack>
      {intro && <Intro ready={ready} short={!!state.live} onDone={endIntro} />}
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppStoreProvider>
        <CloudProvider>
          <RootNavigator />
        </CloudProvider>
      </AppStoreProvider>
    </SafeAreaProvider>
  );
}
