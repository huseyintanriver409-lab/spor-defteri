import { describe, expect, it } from "vitest";
import { CAL_SCOPE, createGoogleAuth, DRIVE_SCOPE, TASKS_SCOPE } from "../apps/mobile/src/cloud/googleAuth.ts";

function library(over: { signedIn?: boolean; scopes?: string[]; grant?: boolean; fail?: unknown } = {}) {
  const calls: string[] = [];
  const s = { signedIn: true, scopes: [DRIVE_SCOPE], grant: true, ...over };
  const user = () => ({ type: "success", data: { user: { id: "u1", email: "a@b.c", name: "A", photo: null }, scopes: [...s.scopes] } });
  const lib = {
    configure: (o: { scopes?: string[] }) => { calls.push("configure " + o.scopes!.length); },
    hasPlayServices: async () => { calls.push("play"); return true; },
    signIn: async () => { calls.push("signIn"); s.signedIn = true; return user(); },
    signInSilently: async () => {
      calls.push("silent");
      if (s.fail) throw s.fail;
      return s.signedIn ? user() : { type: "noSavedCredentialFound", data: null };
    },
    addScopes: async ({ scopes }: { scopes: string[] }) => {
      calls.push("addScopes " + scopes.length);
      if (!s.grant) throw new Error("Failed to add scopes.");
      s.scopes.push(...scopes);
      return user();
    },
    getTokens: async () => { calls.push("getTokens"); return { accessToken: "tok" }; },
    clearCachedAccessToken: async (t: string) => { calls.push("clear " + t); },
    signOut: async () => { calls.push("signOut"); },
    revokeAccess: async () => { calls.push("revoke"); },
  };
  return { calls, s, lib, auth: createGoogleAuth(lib, "client") };
}
const windows = (calls: string[]) => calls.filter(c => c === "signIn" || c.startsWith("addScopes") || c === "play");

describe("googleAuth", () => {
  it("yalnız Drive ile yapılandırır, sessizce token verir", async () => {
    const l = library();
    expect(await l.auth.token([DRIVE_SCOPE], false)).toEqual({ token: "tok", account: { id: "u1", email: "a@b.c", name: "A", photo: "" } });
    expect(l.calls).toEqual(["configure 1", "silent", "getTokens"]);
  });

  it("etkileşimsizken giriş ve kapsam eksikse pencere açmadan hata verir", async () => {
    const out = library({ signedIn: false });
    await expect(out.auth.token([DRIVE_SCOPE], false)).rejects.toMatchObject({ code: "signin" });
    const narrow = library();
    await expect(narrow.auth.token([CAL_SCOPE], false)).rejects.toMatchObject({ code: "scope" });
    expect(windows([...out.calls, ...narrow.calls])).toEqual([]);
    expect(narrow.calls).not.toContain("getTokens");
  });

  it("etkileşimliyken yalnız eksik kapsamı ister; reddedilirse scope", async () => {
    const l = library();
    await l.auth.token([DRIVE_SCOPE, CAL_SCOPE, TASKS_SCOPE], true);
    expect(windows(l.calls)).toEqual(["addScopes 2"]);
    const denied = library({ grant: false });
    await expect(denied.auth.token([CAL_SCOPE], true)).rejects.toMatchObject({ code: "scope" });
  });

  it("Android hata kodlarını ayırır ve hata metnine ayrıntı koymaz", async () => {
    for (const [code, expected] of [["10", "config"], ["7", "offline"], ["12501", "cancelled"], ["8", "failed"]]) {
      const l = library({ fail: Object.assign(new Error("gizli a@b.c"), { code }) });
      const error = await l.auth.token([DRIVE_SCOPE], true).catch(e => e);
      expect(error).toMatchObject({ code: expected, message: expected });
    }
    await expect(createGoogleAuth({} as any, "").token([], true)).rejects.toMatchObject({ code: "config" });
  });

  it("getTokens ağ hatası çevrimdışı sayılır, diğerleri sayılmaz", async () => {
    for (const [message, expected] of [["NetworkError", "offline"], ["BadAuthentication", "failed"]]) {
      const l = library();
      // Android: kütüphane IOException'ı code "getTokens" ve özgün iletiyle geçirir
      const lib = { getTokens: async () => { throw Object.assign(new Error(message), { code: "getTokens" }); } };
      Object.assign(l.lib, lib);
      await expect(l.auth.token([DRIVE_SCOPE], false)).rejects.toMatchObject({ code: expected });
    }
  });

  it("çıkışta signOut; revokeAccess hiç çağrılmaz", async () => {
    const l = library({ signedIn: false });
    await l.auth.signIn();
    await l.auth.token([DRIVE_SCOPE], false);
    await l.auth.clearToken("tok");
    await l.auth.signOut();
    expect(l.calls).toContain("signOut");
    expect(l.calls).toContain("clear tok");
    expect(l.calls).not.toContain("revoke");
  });
});
