/* Google girişi (arayüz arkasında). Native kütüphane dışarıdan verilir: bu dosya RN modülü yüklemez.
   Gerçek bağlantı googleNative.ts'te. revokeAccess bilerek arayüzde YOK: aynı Google projesindeki
   Notita ve bağlayıcıların izni de düşer. Token saklanmaz ve loglanmaz. */

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
export const CAL_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
export const TASKS_SCOPE = "https://www.googleapis.com/auth/tasks";

export interface GoogleAccount { id: string; email: string; name: string; photo: string }
export type AuthCode = "signin" | "scope" | "cancelled" | "config" | "play" | "offline" | "failed";
export class GoogleAuthError extends Error {
  constructor(readonly code: AuthCode) { super(code); }
}

export interface GoogleAuth {
  // Hesap penceresi açar
  signIn(): Promise<GoogleAccount>;
  // interactive:false iken hiçbir pencere açmaz: giriş ya da kapsam yoksa hata verir
  token(scopes: string[], interactive: boolean): Promise<{ token: string; account: GoogleAccount }>;
  clearToken(token: string): Promise<void>;
  signOut(): Promise<void>;
}

interface NativeUser {
  user: { id: string; email: string; name: string | null; photo: string | null };
  scopes: string[];
}
interface NativeResponse { type: string; data: NativeUser | null }
// @react-native-google-signin/google-signin 17 içindeki GoogleSignin'in kullanılan kısmı
export interface GoogleLib {
  configure(options: { webClientId?: string; scopes?: string[] }): void;
  hasPlayServices(options: { showPlayServicesUpdateDialog: boolean }): Promise<boolean>;
  signIn(): Promise<NativeResponse>;
  signInSilently(): Promise<NativeResponse>;
  addScopes(options: { scopes: string[] }): Promise<NativeResponse | null>;
  getTokens(): Promise<{ accessToken: string }>;
  clearCachedAccessToken(token: string): Promise<unknown>;
  signOut(): Promise<unknown>;
}

// Android durum kodları: 4 giriş gerekli, 7 ağ, 10 DEVELOPER_ERROR, 12501 vazgeçildi
const CODES: Record<string, AuthCode> = {
  "4": "signin", "7": "offline", "10": "config", "12501": "cancelled", PLAY_SERVICES_NOT_AVAILABLE: "play",
};
function authError(e: unknown, fallback: AuthCode = "failed") {
  if (e instanceof GoogleAuthError) return e;
  return new GoogleAuthError(CODES[String((e as { code?: unknown } | null)?.code)] ?? fallback);
}
async function native<T>(run: () => Promise<T>, fallback?: AuthCode): Promise<T> {
  try { return await run(); } catch (e) { throw authError(e, fallback); }
}
// Ağ yokken Play Hizmetleri getToken IOException("NetworkError") atar; kütüphane bunu durum kodu
// olmadan, özgün iletiyle geçirir
async function accessToken(lib: GoogleLib) {
  try { return (await lib.getTokens()).accessToken; }
  catch (e) {
    throw (e as { message?: unknown } | null)?.message === "NetworkError" ? new GoogleAuthError("offline") : authError(e);
  }
}
const accountOf = ({ user }: NativeUser): GoogleAccount =>
  ({ id: user.id, email: user.email || "", name: user.name || "", photo: user.photo || "" });

export function createGoogleAuth(lib: GoogleLib, webClientId: string): GoogleAuth {
  let configured = false;
  const configure = () => {
    if (configured) return;
    if (!webClientId) throw new GoogleAuthError("config");
    // Yalnız Drive: diğer kapsamlar gerekince addScopes ile istenir, yoksa sessiz giriş düşerdi
    lib.configure({ webClientId, scopes: [DRIVE_SCOPE] });
    configured = true;
  };
  async function ask(): Promise<NativeUser> {
    await native(() => lib.hasPlayServices({ showPlayServicesUpdateDialog: true }), "play");
    const res = await native(() => lib.signIn());
    if (res.type !== "success" || !res.data) throw new GoogleAuthError("cancelled");
    return res.data;
  }
  return {
    async signIn() {
      configure();
      return accountOf(await ask());
    },
    async token(scopes, interactive) {
      configure();
      const silent = await native(() => lib.signInSilently());
      let user = silent.type === "success" ? silent.data : null;
      if (!user) {
        if (!interactive) throw new GoogleAuthError("signin");
        user = await ask();
      }
      const missing = (u: NativeUser) => scopes.filter(s => !u.scopes.includes(s));
      if (missing(user).length) {
        if (!interactive) throw new GoogleAuthError("scope");
        const wanted = missing(user);
        const res = await native(() => lib.addScopes({ scopes: wanted }), "scope");
        if (res?.type !== "success" || !res.data || missing(res.data).length) throw new GoogleAuthError("scope");
        user = res.data;
      }
      return { token: await accessToken(lib), account: accountOf(user) };
    },
    async clearToken(token) { await native(() => lib.clearCachedAccessToken(token)); },
    async signOut() {
      configure();
      await native(() => lib.signOut());
    },
  };
}
