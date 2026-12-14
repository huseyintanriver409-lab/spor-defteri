import { afterEach, describe, it, expect, vi } from "vitest";
import tr from "@spor-defteri/core/i18n/tr";
import en from "@spor-defteri/core/i18n/en";
import {
  detectLang, fmtNum, getLangPref, lang, onLangChange, setLangPref, setLangStore, setSystemLangProvider, t,
} from "@spor-defteri/core/i18n";
import { DAYS, MONTHS, MONTHS_LONG, niceDate } from "@spor-defteri/core/dates";
import { groupLabel } from "@spor-defteri/core/library";
import { LOAD_TIERS, MUSCLE_COMMON, SESSION_TIERS } from "@spor-defteri/core/musclemap";
import { SUMMARY } from "@spor-defteri/core/muscledata";
import { calDescription } from "@spor-defteri/core/calendar";

const flat = (d: Record<string, Record<string, string>>) =>
  Object.fromEntries(Object.entries(d).flatMap(([ns, o]) => Object.entries(o).map(([k, v]) => [ns + "." + k, v])));
const TR = flat(tr), EN = flat(en);
const holders = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort().join(",");

const coreSources = import.meta.glob<string>(
  ["../packages/core/src/**/*.ts", "../packages/sync/src/**/*.ts"],
  { query: "?raw", import: "default", eager: true },
);

afterEach(() => {
  setLangStore(null);
  setSystemLangProvider(null);
});

describe("i18n sözlükleri (core)", () => {
  it("tr ve en aynı ad alanı ve anahtar kümesine sahip", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(tr).sort());
    expect(Object.keys(EN).sort()).toEqual(Object.keys(TR).sort());
  });
  it("boş değer yok", () => {
    for (const [k, v] of [...Object.entries(TR), ...Object.entries(EN)]) expect(v.trim(), k).not.toBe("");
  });
  it("yer tutucu kümeleri aynı", () => {
    for (const k of Object.keys(TR)) expect(holders(EN[k]), k).toBe(holders(TR[k]));
  });
  it("core ve sync paketlerinde kullanılan anahtarlar tanımlı", () => {
    const keys = new Set<string>();
    for (const [f, src] of Object.entries(coreSources)) {
      if (!f.includes("/i18n/")) {
        for (const m of src.matchAll(/\bt\(\s*(["'])([a-z0-9_]+\.[a-z0-9_]+)\1/g)) keys.add(m[2]);
      }
    }
    for (const k of keys) {
      expect(TR[k], "tr " + k).toBeDefined();
      expect(EN[k], "en " + k).toBeDefined();
    }
  });
});

describe("i18n işlevleri ve adaptörleri", () => {
  it("detectLang", () => {
    expect(detectLang("tr-TR")).toBe("tr"); expect(detectLang("TR")).toBe("tr");
    expect(detectLang("en-US")).toBe("en"); expect(detectLang("de")).toBe("en"); expect(detectLang()).toBe("en");
  });
  it("t: yer tutucu ve geri düşüş (adaptörsüz varsayılan tr)", () => {
    expect(t("settings.lang_label")).toBe("Dil");
    expect(t("yok.anahtar")).toBe("yok.anahtar");
    expect(t("anahtarsiz")).toBe("anahtarsiz");
  });
  it("fmtNum tr varsayılan", () => { expect(fmtNum(1234.5)).toBe("1.234,5"); });

  it("setLangStore ile kalıcı dil tercihi okunur ve yazılır", () => {
    let saved: string | null = "en";
    setLangStore({
      get: () => saved,
      set: v => { saved = v; },
    });
    expect(getLangPref()).toBe("en");
    expect(lang()).toBe("en");
    expect(fmtNum(1234.5)).toBe("1,234.5");
    expect(t("settings.lang_label")).toBe("Language");

    setLangPref("tr");
    expect(saved).toBe("tr");
    expect(lang()).toBe("tr");
    expect(t("settings.lang_label")).toBe("Dil");
  });

  it("setSystemLangProvider system tercihinde etkin dili belirler", () => {
    setSystemLangProvider(() => "en-US");
    expect(getLangPref()).toBe("system");
    expect(lang()).toBe("en");
    expect(t("settings.lang_label")).toBe("Language");

    setSystemLangProvider(() => "tr-TR");
    expect(lang()).toBe("tr");
  });

  it("onLangChange dil değiştiğinde dinleyicileri bildirir ve abonelik iptalini destekler", () => {
    const spy = vi.fn();
    const unsub = onLangChange(spy);
    setLangPref("en");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenLastCalledWith("en");

    // Aynı dil tekrar seçilince gereksiz tetiklenmez
    setLangPref("en");
    expect(spy).toHaveBeenCalledTimes(1);

    setLangPref("tr");
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenLastCalledWith("tr");

    unsub();
    setLangPref("en");
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("dates, library, musclemap, muscledata ve calendar dile göre tembel (lazy) güncellenir", () => {
    setLangPref("tr");
    expect(MONTHS[0]).toBe("Oca");
    expect(MONTHS_LONG[0]).toBe("Ocak");
    expect(DAYS[1]).toBe("Pazartesi");
    expect(niceDate("2026-01-05")).toBe("5 Oca 2026, Pazartesi");
    const trCommon = MUSCLE_COMMON["Göğüs"];
    const trLoad = LOAD_TIERS[0][1];
    const trSession = SESSION_TIERS[0][1];
    const trSummary = SUMMARY["Göğüs"];
    const trCalDesc = calDescription();
    const trGroup = groupLabel("Kardiyo");

    setLangPref("en");
    expect(MONTHS[0]).toBe("Jan");
    expect(MONTHS_LONG[0]).toBe("January");
    expect(DAYS[1]).toBe("Monday");
    expect(niceDate("2026-01-05")).toBe("5 Jan 2026, Monday");
    expect(MUSCLE_COMMON["Göğüs"]).not.toBe(trCommon);
    expect(LOAD_TIERS[0][1]).not.toBe(trLoad);
    expect(SESSION_TIERS[0][1]).not.toBe(trSession);
    expect(SUMMARY["Göğüs"]).not.toBe(trSummary);
    expect(calDescription()).not.toBe(trCalDesc);
    expect(groupLabel("Kardiyo")).not.toBe(trGroup);
  });
});
