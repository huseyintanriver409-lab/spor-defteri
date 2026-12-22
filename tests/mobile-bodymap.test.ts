import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { setLangStore } from "@spor-defteri/core/i18n";
import { DARK_PALETTE, LIGHT_PALETTE } from "../apps/mobile/src/theme";
import { ART } from "../apps/mobile/src/components/body/bodyArt";
import {
  bodyColors, faceMuscles, hitMuscles, markers, paintedTiers, pathBox, regionParts, regionTier, sides,
} from "../apps/mobile/src/components/body/geometry";
import { bounds, inFill } from "../apps/mobile/src/components/body/path";
// @ts-expect-error Web çizimi tip bildirimsiz JS.
import { ART as webArt } from "../apps/web/src/app/bodyart.js";

const stub = (): any => new Proxy(function () {}, {
  get: (_, k) => k === Symbol.toPrimitive ? () => "" : k === "length" ? 0 : stub(),
  apply: () => stub(), construct: () => stub(), set: () => true,
});
let web: { bodyMap(tiers: Record<string, string>, options: { paintedTiers: Set<string> }): string };
let state: { prefs: { body?: string } };
beforeAll(async () => {
  setLangStore({ get: () => "tr", set() {} });
  const storage = { getItem: () => null, setItem() {}, removeItem() {} };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
  for (const g of ["document", "window", "navigator", "matchMedia", "addEventListener", "requestAnimationFrame"]) {
    vi.stubGlobal(g, stub());
  }
  // @ts-expect-error Web modülü tip bildirimsiz JS.
  web = await import("../apps/web/src/app/bodymap.js");
  // @ts-expect-error Web deposu tip bildirimsiz JS.
  ({ state } = await import("../apps/web/src/app/store.js"));
});
afterAll(() => {
  setLangStore(null);
  vi.unstubAllGlobals();
});

it("keeps the web art and complete MIT notice", () => {
  expect(ART).toEqual(webArt);
  const read = (file: string) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  const license = read("apps/web/src/app/bodyart.js").split("*/")[0] + "*/";
  expect(license).toContain("MIT License");
  expect(read("apps/mobile/src/components/body/bodyArt.ts").startsWith(license)).toBe(true);
});

it("matches the CSS tokens of both themes", () => {
  const css = readFileSync("apps/web/src/styles.css", "utf8");
  const names: Record<string, string> = {
    yok: "mz", base: "bm-base", teal: "teal", hazir: "good", toparlaniyor: "warn", yorgun: "danger", asiri: "over",
    "assign-main": "text", sec: "accent-line",
  };
  for (const palette of [DARK_PALETTE, LIGHT_PALETTE]) {
    const colors = bodyColors(palette);
    const keys = Object.keys(colors).filter(k => k.startsWith("g-"));
    expect(keys).toHaveLength(7);
    for (const key of [...Object.keys(names), ...keys]) {
      const values = [...css.matchAll(new RegExp("--" + (names[key] ?? key) + ":([^;]+);", "g"))];
      expect(colors[key].toLowerCase().replace(",0.", ",.")).toBe(values[palette.isDark ? 0 : 1][1].toLowerCase());
    }
  }
});

for (const sex of ["m", "f"] as const) {
  it(sex + " matches web paths, merged tiers and painted set", () => {
    state.prefs.body = sex;
    let seed = 829;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const muscles = sides.flatMap(side => regionParts(sex, side).flatMap(([, , ms]) => ms || []));
    for (let i = 0; i < 16; i++) {
      const choices = i % 2 ? ["hazir", "toparlaniyor", "yorgun", "asiri", "yok"]
        : ["g-yok", "g-dusuk", "g-koruma", "g-minimum", "g-iyi", "g-yuksek", "g-maksimum", "g-hasar"];
      const tiers = Object.fromEntries(muscles.map(m => [m, choices[Math.floor(random()*choices.length)]]));
      const painted = new Set<string>();
      const html = web.bodyMap(tiers, { paintedTiers: painted });
      expect(paintedTiers(sex, tiers)).toEqual(painted);
      const figures = html.split('<g class="bm-m">').slice(1);
      sides.forEach((side, j) => {
        const actual = regionParts(sex, side).flatMap(([, ds, ms]) =>
          ds.map(d => [d, ms?.join("|"), ms && regionTier(ms, tiers)]));
        const expected = [...figures[j].split("</g>")[0].matchAll(/<path [^>]+>/g)].map(([tag]) =>
          ["d", "data-m", "data-t"].map(key => tag.match(new RegExp(' ' + key + '="([^"]*)"'))?.[1]));
        expect(actual).toEqual(expected);
        expect(faceMuscles(sex, side)).toEqual([...new Set(expected.flatMap(([, ms]) => ms?.split("|") ?? []))]);
      });
    }
  });

  it(sex + " hits each largest muscle part with both letterbox directions", () => {
    for (const side of sides) {
      const [x, y, w, h] = ART[sex][side][0].split(" ").map(Number);
      const parts = regionParts(sex, side);
      for (const [, ds, ms] of parts) {
        if (!ms) continue;
        const area = (d: string) => {
          const [l, t, r, b] = pathBox(d);
          return (r-l)*(b-t);
        };
        const d = [...ds].sort((a, b) => area(b)-area(a))[0];
        const [l, t, r, b] = pathBox(d);
        expect(bounds(d)).toEqual(pathBox(d).map(v => expect.closeTo(v, 5)));
        const grid = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9];
        const points = grid.flatMap(a => grid.map(c => [l+a*(r-l), t+c*(b-t)]));
        const [u, v] = points.find(([a, c]) => inFill(d, a, c))!;
        for (const [dx, dy] of [[40, 0], [0, 50]]) {
          const hit = hitMuscles(sex, side, (u-x)/4+dx, (v-y)/4+dy, w/4+2*dx, h/4+2*dy);
          expect(hit.slice(0, ms.length), d.slice(0, 20)).toEqual(ms);
          expect(hit.length).toBeLessThanOrEqual(5);
        }
        if (ms.includes("Rotator Manşet")) {
          expect(hitMuscles(sex, side, (r-x)/4+4, (v-y)/4, w/4, h/4)).toContain(ms[0]);
        }
      }
      expect(hitMuscles(sex, side, 0, 0, w/3, h/3)).toEqual([]);
    }
  });

  it(sex + " shows soreness only when eligible, shared warnings in front only", () => {
    const tiers = { Triceps: "g-hasar", Lat: "toparlaniyor", Bel: "hazir" };
    expect(markers(sex, "front", tiers).map(m => m.muscle)).toEqual(["Triceps"]);
    expect(markers(sex, "back", tiers)).toEqual([]);
    expect(markers(sex, "back", tiers, ["Lat", "Bel"])).toMatchObject([{ muscle: "Lat", risk: false }]);
  });
}

it("limits crowded hits and uses a screen-sized fallback radius", () => {
  expect(hitMuscles("m", "back", 50, 80, 160, 315)).toEqual([
    "Lat", "Triceps", "Arka Omuz", "Yan Omuz", "Rotator Manşet",
  ]);
  expect(hitMuscles("m", "front", 5, 85, 160, 315)).toEqual(["Biceps"]);
  expect(hitMuscles("m", "front", 10, 170, 320, 630)).toEqual([]);
});

it("parses compact arc flags, relative moves, compound nonzero fills and repeated coordinates", () => {
  const d = "M0 0h40v40H0z m10 10v20h20v-20z";
  expect(inFill(d, 5, 20)).toBe(true);
  expect(inFill(d, 15, 20)).toBe(false);
  expect(inFill("M0 10a10 10 0 0120 0 10 10 0 01-20 0Z", 10, 10)).toBe(true);
  expect(inFill("M.5.5 15.5.5 15.5 15.5z", 10, 5)).toBe(true);
});
