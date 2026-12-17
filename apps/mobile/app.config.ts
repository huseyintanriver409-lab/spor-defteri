import type { ExpoConfig, ConfigContext } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => {
  const isProd = process.env.APP_VARIANT === "prod";

  return {
    ...config,
    name: isProd ? "RepTrack" : "RepTrack Dev",
    slug: "reptrack",
    version: "0.3.0",
    orientation: "portrait",
    scheme: "reptrack",
    userInterfaceStyle: "automatic",
    android: {
      package: isProd
        ? "io.github.huseyintanriver409lab.reptrack"
        : "io.github.huseyintanriver409lab.reptrack.dev",
      versionCode: 1,
      permissions: [
        "android.permission.POST_NOTIFICATIONS",
        "android.permission.SCHEDULE_EXACT_ALARM",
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
      "expo-notifications",
      "expo-localization",
      "expo-sharing",
    ],
    experiments: {
      typedRoutes: true,
    },
  };
};
