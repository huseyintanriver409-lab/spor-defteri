// Native kütüphaneyi GoogleAuth arayüzüne bağlar. Testler bu dosyayı içe aktarmaz.
import { GoogleSignin } from "@react-native-google-signin/google-signin";
import { createGoogleAuth } from "./googleAuth";

export const googleAuth = () =>
  createGoogleAuth(GoogleSignin, process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || "");
