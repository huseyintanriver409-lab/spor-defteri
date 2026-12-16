import type { ExpoConfig, ConfigContext } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => {
  const isProd = process.env.APP_VARIANT === "prod";

  return {
    ...config,
    name: isProd ? "Spor Defteri" : "Spor Defteri Dev",
    slug: "spor-defteri",
    version: "0.3.0",
    orientation: "portrait",
    scheme: "spordefteri",
    userInterfaceStyle: "automatic",
    android: {
      package: isProd
        ? "io.github.huseyintanriver409lab.spordefteri"
        : "io.github.huseyintanriver409lab.spordefteri.dev",
      versionCode: 4,
      permissions: [
        "android.permission.POST_NOTIFICATIONS",
        "android.permission.SCHEDULE_EXACT_ALARM",
        "android.permission.VIBRATE",
      ],
    },
    ios: {
      bundleIdentifier: isProd
        ? "io.github.huseyintanriver409lab.spordefteri"
        : "io.github.huseyintanriver409lab.spordefteri.dev",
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
