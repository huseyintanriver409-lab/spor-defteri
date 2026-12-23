import type { ExpoConfig, ConfigContext } from "expo/config";
import {
  AndroidConfig,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidStyles,
  type ConfigPlugin,
} from "expo/config-plugins";

const ACCENT = "#D7263D";

/** Sistem pencerelerinin (Alert) düğmeleri: açık temada vurgu rengi, koyuda okunur kırık beyaz. */
const withAccentColor: ConfigPlugin = config => {
  const setColor = (value: string) => (mod: { modResults: AndroidConfig.Resources.ResourceXML }) => {
    mod.modResults = AndroidConfig.Colors.assignColorValue(mod.modResults, { name: "dialogAccent", value });
    return mod;
  };
  config = withAndroidColors(config, setColor("#B81D33") as never);
  config = withAndroidColorsNight(config, setColor("#F2EDE4") as never);
  return withAndroidStyles(config, mod => {
    const theme = mod.modResults.resources.style?.find(s => s.$.name === "AppTheme");
    if (theme) {
      theme.item = theme.item.filter(i => i.$.name !== "colorAccent");
      theme.item.push({ $: { name: "colorAccent" }, _: "@color/dialogAccent" });
    }
    return mod;
  });
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const isProd = process.env.APP_VARIANT === "prod";

  return withAccentColor({
    ...config,
    name: isProd ? "RepTrack" : "RepTrack Dev",
    slug: "reptrack",
    version: "0.3.0",
    orientation: "portrait",
    scheme: "reptrack",
    userInterfaceStyle: "automatic",
    icon: "./assets/icon.png",
    primaryColor: ACCENT,
    android: {
      package: isProd
        ? "io.github.huseyintanriver409lab.reptrack"
        : "io.github.huseyintanriver409lab.reptrack.dev",
      versionCode: 1,
      adaptiveIcon: { foregroundImage: "./assets/icon.png", backgroundColor: ACCENT },
      permissions: [
        "android.permission.POST_NOTIFICATIONS",
        "android.permission.SCHEDULE_EXACT_ALARM",
        // Android 13+: dinlenme bildirimi zamanında gelsin (yoksa ~1 dk gecikir). Play'de zamanlayıcı beyanı ister.
        "android.permission.USE_EXACT_ALARM",
        "android.permission.VIBRATE",
      ],
    },
    ios: {
      bundleIdentifier: isProd
        ? "io.github.huseyintanriver409lab.reptrack"
        : "io.github.huseyintanriver409lab.reptrack.dev",
    },
    plugins: [
      "expo-router",
      "@react-native-google-signin/google-signin",
      ["expo-notifications", { icon: "./assets/notification.png", color: ACCENT }],
      // Ölçü ve renk src/components/Intro.tsx ile aynı: açılış animasyonu bu görüntüden devam eder
      ["expo-splash-screen", { image: "./assets/splash.png", imageWidth: 240, backgroundColor: ACCENT }],
      "expo-localization",
      "expo-sharing",
    ],
    experiments: {
      typedRoutes: true,
    },
  });
};
