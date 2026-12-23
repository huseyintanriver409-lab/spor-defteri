import { afterAll, describe, expect, it, vi } from "vitest";
import { setLangPref } from "@spor-defteri/core/i18n";
import { DEFAULTS } from "@spor-defteri/core/schema";
import { describeProgram, describeSession } from "../apps/mobile/src/cloud/texts.ts";

vi.mock("../apps/web/src/app/store.js", async () => {
  const { fmtNum } = await import("@spor-defteri/core/i18n");
  const { DEFAULTS } = await import("@spor-defteri/core/schema");
  return {
    ...await import("@spor-defteri/core/library"),
    state: DEFAULTS(), fmt: (n: number) => fmtNum(Math.round(n * 10) / 10), $: () => ({ addEventListener() {} }),
  };
});
vi.mock("../apps/web/src/app/layers.js", () => ({}));
vi.mock("../apps/web/src/app/weekly-map.js", () => ({}));
vi.mock("../apps/web/src/app/beginner-volume.js", () => ({}));
vi.mock("../apps/web/src/app/short-help.js", () => ({}));
vi.mock("../apps/web/src/app/yoga.js", () => ({}));
vi.mock("../apps/web/src/app/live.js", () => ({}));
vi.mock("../apps/web/src/app/log.js", () => ({}));
vi.mock("../apps/web/src/app/ui.js", () => ({}));
vi.mock("../apps/web/src/app/bodymap.js", () => ({}));
vi.mock("../apps/web/src/app/importer.js", () => ({}));
vi.mock("../apps/web/src/app/presets.js", () => ({}));
// @ts-expect-error JavaScript app surface.
import * as web from "../apps/web/src/app/programs.js";
// @ts-expect-error JavaScript app surface.
import { state as webState } from "../apps/web/src/app/store.js";

const at = (h: number, m = 0) => +new Date(2026, 11, 23, h, m);
const entry = (id: string, ex: string, ts: number, sets: object[], date = "2026-12-23") => ({ id, ex, ts, date, sets });

function fixture() {
  const state = DEFAULTS();
  state.custom = [{ name: "Kızak", group: "Özel Grup" }];
  state.programs = [{ id: "p", name: "İtiş", items: [{ ex: "Bench Press", sets: 3, reps: "8-10" }, { ex: "Plank" }] }];
  state.entries = [
    entry("2", "Kızak", at(10, 20), [{ w: 1234.55, r: 3, rir: 0 }, { w: "20", r: "5", t: "w" }]),
    entry("1", "Bench Press", at(10, 5), [{ w: 100.5, r: 5, rir: 2 }, { w: 1000, r: 1, rir: "" }]),
    entry("3", "Plank", at(10, 30), [{ sec: 45 }, { sec: 90, w: 12.5 }]),
    entry("4", "Treadmill", at(10, 40), [{ w: 25, r: 4.25 }, { w: 10 }]),
    entry("5", "Child's Pose", at(10, 50), [{ sec: 30 }]),
    entry("6", "Back Squat", at(18), [{ w: 60, r: 8 }]),
    entry("7", "Deadlift", at(9), [{ w: 60, r: 8 }], "2026-12-22"),
  ];
  return state;
}

describe("Takvim metinleri web ile birebir aynı", () => {
  afterAll(() => setLangPref("system"));
  for (const lang of ["tr", "en"] as const) it(lang, () => {
    setLangPref(lang);
    const state = fixture();
    Object.assign(webState, structuredClone(state));
    for (const p of [...state.programs, { id: "x", name: "A + B", items: [] }])
      expect(describeProgram(p as any)).toBe(web.progDetails(p));
    const sessions = [
      { id: "s", date: "2026-12-23", start: at(10), end: at(11, 15), prog: "p" },
      { id: "f", date: "2026-12-23", start: at(10), end: at(10, 45), prog: null },
      // oturum penceresinde kayıt yoksa günün tamamı
      { id: "d", date: "2026-12-23", start: at(2), end: at(2, 30), prog: "silinmiş" },
      { id: "y", date: "2026-12-22", start: at(9), end: at(9, 30) },
      { id: "n", date: "2026-12-20", start: at(9), end: at(9, 30) },
    ];
    for (const s of sessions) expect(describeSession(state, s), s.id).toEqual(web.describeSession(s));
    expect(describeSession(state, sessions[0]).details).toContain("Bench Press: ");
  });
});
