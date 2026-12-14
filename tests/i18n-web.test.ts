import { describe, it, expect } from "vitest";
import html from "../apps/web/spor-defteri.html?raw";
import tr from "@spor-defteri/core/i18n/tr";
import en from "@spor-defteri/core/i18n/en";

const flat = (d: Record<string, Record<string, string>>) =>
  Object.fromEntries(Object.entries(d).flatMap(([ns, o]) => Object.entries(o).map(([k, v]) => [ns + "." + k, v])));
const TR = flat(tr), EN = flat(en);

const webSources = import.meta.glob<string>("../apps/web/src/**/*.{js,ts}", {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("i18n kapsamı (web)", () => {
  it("web kodunda ve HTML'de kullanılan anahtarlar tanımlı", () => {
    const keys = new Set<string>();
    for (const src of Object.values(webSources)) {
      for (const m of src.matchAll(/\bt\(\s*(["'])([a-z0-9_]+\.[a-z0-9_]+)\1/g)) keys.add(m[2]);
    }
    for (const m of html.matchAll(/data-i18n(?:-html|-title|-aria|-placeholder)?="([^"]+)"/g)) keys.add(m[1]);
    expect(keys.size).toBeGreaterThan(0);
    for (const k of keys) {
      expect(TR[k], "tr " + k).toBeDefined();
      expect(EN[k], "en " + k).toBeDefined();
    }
  });
});
