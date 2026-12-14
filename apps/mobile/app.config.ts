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
    },
    ios: {
      bundleIdentifier: isProd
        ? "io.github.huseyintanriver409lab.spordefteri"
        : "io.github.huseyintanriver409lab.spordefteri.dev",
    },
    plugins: [
      "expo-router",
      "@react-native-google-signin/google-signin",
    ],
    experiments: {
      typedRoutes: true,
    },
  };
};
