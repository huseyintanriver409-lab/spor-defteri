import { durText, fmtSec, selectedWeek, measures } from "../apps/mobile/src/components/progress/logic";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { DEFAULTS, type State } from "@spor-defteri/core/schema";
import { CARDIO, LIB, YOGA } from "@spor-defteri/core/library";
import { setLangStore, t } from "@spor-defteri/core/i18n";
import { rankForMuscle } from "@spor-defteri/core/musclemap";
import { type WorkSet } from "@spor-defteri/core/training";
import { createExerciseMeta } from "../apps/mobile/src/store/exerciseMuscles";
import * as mobile from "../apps/mobile/src/store/progressStats";
import { markers, sides } from "../apps/mobile/src/components/body/geometry";

// Load the unmodified web modules with inert browser APIs. Retain individual DOM
// writes so the rendered values, not a second copy of the formulas, are the oracle.
const stub = (): any => new Proxy(function () {}, {
  get: (obj, key) => Reflect.has(obj, key) ? Reflect.get(obj, key)
    : key === Symbol.toPrimitive ? () => "" : stub(),
  apply: () => stub(), construct: () => stub(),
});
const elements = new Map<string, any>();
function el(selector: string) {
  if (!elements.has(selector)) {
    const node = stub();
    const classes = new Set<string>();
    node.classList = {
      add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c),
      toggle: (c: string, on: boolean) => on ? classes.add(c) : classes.delete(c),
      contains: (c: string) => classes.has(c),
    };
    node.querySelectorAll = () => [];
    elements.set(selector, node);
  }
  return elements.get(selector);
}
const now = new Date(2026, 4, 12, 12).getTime();
const monday = new Date(2026, 4, 11);
const day = "2026-05-11", sunday = "2026-05-10";
const bench = "Bench Press (Barbell)", cardio = LIB[CARDIO][0], pose = LIB[YOGA][0];
// The web app is plain JS with no declarations. Keep the loose types on that side.
type WebModule = Record<string, any>;
const loadWeb = (name: string): Promise<WebModule> => import(`../apps/web/src/app/${name}.js`);
let web: WebModule, store: WebModule, map: WebModule, weekly: WebModule;
let ex: WebModule & Pick<ReturnType<typeof createExerciseMeta>, "allEx" | "discoverableEx">;
let language = "tr";
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  setLangStore({ get: () => language, set() {} });
  const storage = { getItem: (k: string) => k === "sporDefteri.lang" ? language : null, setItem() {}, removeItem() {} };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
  for (const g of ["document", "window", "navigator", "matchMedia", "addEventListener", "requestAnimationFrame"]) vi.stubGlobal(g, stub());
  map = await loadWeb("bodymap");
  store = await loadWeb("store");
  ex = await loadWeb("exercises") as typeof ex;
  web = await loadWeb("stats");
  weekly = await loadWeb("weekly-map");
  document.querySelector = el;
  document.querySelectorAll = vi.fn(() => []) as any;
});
beforeEach(() => {
  elements.clear();
  for (const key of Object.keys(ex._mCache)) delete ex._mCache[key];
});
afterAll(() => {
  setLangStore(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function freeze(value: unknown) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return;
  for (const child of Object.values(value)) freeze(child);
  Object.freeze(value);
}
function fixture(patch: Partial<State> = {}) {
  const state = { ...DEFAULTS(), ...patch };
  freeze(state);
  store.setState(state);
  return { state, meta: createExerciseMeta(state) };
}
function entry(ex: string, sets: WorkSet[], date = day, ts = 0) {
  return { id: [date, ex, ts].join("/"), ex, date, ts, sets };
}
const warm = { t: "w", w: 250, r: 1, sec: 900 };
const pair = { sid: "one", w: 30, r: 6, sides: [{ w: 30, r: 6 }, { w: 25, r: 7 }] };
const hold = { sid: "two", sec: 160, sides: [{ sec: 160 }, { sec: 150 }] };
const programs = [
  { id: "a", name: "Split · A", items: [{ ex: bench, sets: 3 }] },
  { id: "b", name: "Split · B", items: [{ ex: "Back Squat", sets: 4 }] },
];

it("matches the complete library, custom groups, fallback rules and unknown names", () => {
  const custom = [
    { name: "Local twist", group: "Karın & Core" }, { name: "Local row", group: CARDIO },
    { name: "My press", group: "Göğüs" }, { name: "Local squat", group: YOGA },
  ];
  const { meta } = fixture({ custom, exPrefs: { [bench]: { timed: true }, Plank: { timed: false } } });
  const names = [...ex.allEx().map(e => e.name), "Custom overhead press", "My RDL", "Space walk", "Diamond push-up"];
  for (const name of names) {
    expect(meta.musclesOf(name), name).toEqual(ex.musclesOf(name));
    expect(meta.musclesOf(name)).toBe(meta.musclesOf(name));
    for (const key of ["groupOf", "isSport", "isYoga", "isCardio", "isTimed"] as const) {
      expect(meta[key](name), name).toBe(ex[key](name));
    }
  }
  const next = fixture({ exMuscles: { [bench]: { Lat: .8, Bel: .2, Trapez: .1 }, "My RDL": {} } });
  for (const name of [bench, "My RDL"]) expect(next.meta.musclesOf(name)).toEqual(ex.musclesOf(name));
  expect(meta.musclesOf(bench)).not.toEqual(next.meta.musclesOf(bench));
});

it.each(["lift", "yoga", "both", "unknown"])("filters discovery and history for focus %s", focus => {
  const { state, meta } = fixture({
    prefs: { ...DEFAULTS().prefs, focus, equip: ["Dumbbell"] },
    entries: [pose, cardio, bench, "Plank", bench].map(n => entry(n, [pair])),
  });
  expect(meta.focus()).toBe(ex.focus());
  expect(meta.liftOn()).toBe(ex.liftOn());
  expect(meta.discoverableEx()).toEqual(ex.discoverableEx());
  el("#histEx").value = bench;
  el("input[name=hMetric]:checked").value = "w";
  web.renderHistSelect();
  const names = mobile.history(state, bench, "w", meta).names;
  expect(el("#histEx").innerHTML).toBe(names.map(n => `<option>${store.esc(n)}</option>`).join(""));
});

it("handles empty logs, missing body weight and a single warmup-only entry", () => {
  const { state, meta } = fixture();
  expect(mobile.weekSummary(state, meta, monday)).toMatchObject({ days: 0, sets: 0, volume: 0, timeMs: 0 });
  expect(mobile.weekLoad(state, meta, monday)).toEqual({});
  expect(mobile.records(state, meta)).toMatchObject({ rows: [], events: [] });
  expect(mobile.power(state)).toMatchObject({ bw: 0, score: null, missingSex: true });
  expect(mobile.recovery(state, meta, now).summary).toEqual(map.fatigueSummary());
  const one = fixture({ entries: [entry(bench, [warm])] });
  const h = mobile.history(one.state, bench, "w", one.meta);
  expect(h).toMatchObject({ count: 1, points: [], forecast: null, max: null, oneRM: null });
  expect(mobile.chartGeometry(h.points, null, 300, 150)).toBeNull();
});

it("matches web metrics for weights, timed sets, yoga sides and cardio", () => {
  const entries = [
    entry(bench, [warm, pair, { w: "80", r: "13" }]),
    entry("Plank", [warm, { sec: 50 }, { sec: 20 }]),
    entry(pose, [warm, hold]), entry(cardio, [{ w: 5, t: "w" }, { w: "25", r: 3 }]),
  ];
  const { meta } = fixture({ entries });
  for (const e of entries) for (const metric of ["w", "e", "v", "max", "sum"] as const) {
    expect(mobile.sessionValue(e, metric, meta)).toBe(web.sessionValue(e, metric, ex.isCardio(e.ex)));
  }
});

it.each([["Plank", false], [pose, false], [cardio, false], [cardio, true]] as const)(
  "matches history boxes for %s with timed override %s", (name, override) => {
    const { state, meta } = fixture({
      entries: [entry(name, [warm, hold, { sec: 30, w: 10 }])],
      exPrefs: override ? { [name]: { timed: true } } : {},
    });
    el("#histEx").value = name;
    el("input[name=hMetricT]:checked").value = "sum";
    el("input[name=hMetric]:checked").value = "w";
    web.renderHist();
    const h = mobile.history(state, name, "sum", meta);
    const display = (v: number | null) => v === null ? "–" : ex.fmtSec(v);
    expect([display(h.max), display(h.oneRM)]).toEqual([el("#hMax").textContent, el("#h1rm").textContent]);
  },
);

it("uses Monday through Sunday, excluding warmups and counting a unilateral pair once", () => {
  const end = new Date(2026, 4, 11, 18).getTime();
  const { state, meta } = fixture({
    entries: [entry(bench, [warm, pair]), entry(bench, [pair], sunday), entry(cardio, [{ w: 15 }], "2026-05-17")],
    sessions: [{ id: "s", date: day, start: end - 3900000, end }, { id: "prev", date: sunday, start: 0, end: 1000 }],
  });
  web.renderWeek();
  const w = mobile.weekSummary(state, meta, monday);
  expect(w).toMatchObject({ days: 2, sets: 1, volume: 180, timeMs: 3900000 });
  expect([w.days, w.sets, store.fmt(w.volume), ex.durText(w.timeMs)])
    .toEqual(["#sDays", "#sSets", "#sVol", "#sTime"].map(k => el(k).textContent));
  expect(mobile.weekLoad(state, meta, monday)).toEqual(map.weekSets());
  const next = fixture({ entries: [...state.entries, entry(bench, [pair], "2026-05-18")] });
  expect(mobile.weekLoad(next.state, next.meta, monday)).toEqual(mobile.weekLoad(state, meta, monday));
  expect(mobile.weekSets(next.state, next.meta, new Date(now))).toEqual(map.weekSets());
});

it("matches yoga-only totals, daily threshold and previous week comparison", () => {
  const { state, meta } = fixture({
    prefs: { ...DEFAULTS().prefs, focus: "yoga" },
    entries: [entry(pose, [warm, hold]), entry(pose, [{ sec: 89 }], sunday)],
  });
  web.renderWeek();
  const yoga = mobile.weekSummary(state, meta, monday).yoga!;
  expect(yoga).toMatchObject({ minutes: 5, poses: 1, diff: 4, goal: { days: 1, progress: 1 / 3 } });
  expect(yoga.minutes).toBe(el("#yMin").textContent);
  expect(yoga.poses).toBe(el("#yPoses").textContent);
  expect(el("#yNote").innerHTML).toBe(t("stats.vs_last", { d: "+" + yoga.diff }));
});

it("matches web soreness icons on both faces after yesterday's beginner squat and bench sets", () => {
  const set = { w: 40, r: 8 };
  const { state, meta } = fixture({
    profile: { ...DEFAULTS().profile, exp: "new", expAt: monday.getTime() },
    entries: [entry("Back Squat", Array(8).fill(set)), entry(bench, [set])],
  });
  const data = mobile.recovery(state, meta, now);
  const html: string = map.bodyMap(map.fatigueTiers());
  const figures = html.split("<figure>").slice(1);
  expect(data.sorenessMuscles).toContain("Quadriceps");
  sides.forEach((side, i) => {
    const expected = [...figures[i].matchAll(/data-soreness="([^"]+)"/g)].map(match => match[1]);
    const icons = markers(data.model, side, data.tiers, data.sorenessMuscles);
    expect(icons.map(icon => icon.muscle)).toEqual(expected);
    expect(icons.every(icon => !icon.risk)).toBe(true);
  });
  expect(mobile.sorenessMuscles(data.map, {})).toEqual([]);
  expect(mobile.sorenessMuscles({}, data.tiers)).toEqual([]);
});

it("uses web recovery, fatigue levels, primary muscles and program shares", () => {
  const { state, meta } = fixture({
    programs, exMuscles: { [bench]: { "Göğüs": 1, Triceps: .5 } },
    entries: [entry(bench, [warm, pair, { w: 50, r: 8, t: "f" }]), entry(pose, [hold])],
  });
  const r = mobile.recovery(state, meta, now);
  expect(r.map).toEqual(web.recoveryMap());
  expect(r.tiers).toEqual(map.fatigueTiers());
  expect(r.summary).toEqual(map.fatigueSummary());
  expect(r.ranked.map(x => x.p.id)).toEqual(["b", "a"]);
  expect(r.ranked[1].s).toBe(r.map["Göğüs"].pct);
  const detail = mobile.muscleDetail(state, "Triceps", meta, now);
  expect(mobile.muscleDetail(state, "Triceps", meta, now, r.map).r).toBe(r.map.Triceps);
  expect(detail.r).toEqual(r.map.Triceps);
  expect(detail.tier).toBe(r.tiers.Triceps);
  expect(detail.ago).toBe(t("bodymap.hours_ago", { n: 18 }));
  expect(detail.programs).toEqual([{ p: programs[0], sets: 1.5 }]);
  const names = ex.discoverableEx().filter(e => e.group !== YOGA).map(e => e.name);
  expect(detail.list).toEqual(rankForMuscle("Triceps", names, ex.musclesOf, { [bench]: 1, [pose]: 1 }));
});

it.each(["group", "scheduled", "expired"])("matches %s program load", mode => {
  const plan = { ...DEFAULTS().plan, days: mode === "group" ? {} : { MO: { prog: "a" }, TH: { prog: "a" } },
    until: mode === "expired" ? "2000-01-01" : "" };
  const { state, meta } = fixture({ programs, plan });
  for (const id of ["a", "b"]) expect(mobile.programWeek(state, id, meta)).toEqual(weekly.programWeek(id));
});

it("caps the weekly map at maximum, including loads above the session damage threshold", () => {
  for (const n of [.5, 1, 3, 5, 7, 9, 30]) {
    const load = { "Göğüs": n };
    const tier = mobile.weeklyTiers(load)["Göğüs"];
    expect(map.weeklyLoadHTML({ load, perWeek: 3 })).toContain(`data-t="${tier}"`);
    if (n >= 9) expect(tier).toBe("g-maksimum");
  }
});

it("matches web history boxes, the eight-point trend and projected chart positions", () => {
  const entries = Array.from({ length: 9 }, (_, i) =>
    entry(bench, [warm, { w: i === 0 ? 150 : 60 + i, r: 1 }], "2026-05-0" + (i + 1)));
  const { state, meta } = fixture({ entries });
  const h = mobile.history(state, bench, "e", meta);
  expect(h.forecast).toMatchObject({ n: 8, slope: 1, pred: 96, plateau: false });
  expect(h.proj).toEqual({ date: "2026-06-06", v: 96 });
  expect(mobile.history(state, bench, "w", meta).proj).toBeNull();
  el("#histEx").value = bench;
  el("input[name=hMetric]:checked").value = "e";
  web.renderHist();
  expect([store.fmt(h.max), store.fmt(h.oneRM), h.count])
    .toEqual(["#hMax", "#h1rm", "#hCount"].map(k => el(k).textContent));
  const geometry = mobile.chartGeometry(h.points, h.proj, 600, 190)!;
  const path = geometry.points.map(({ x, y }, i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  expect(el("#histChart").innerHTML).toContain(`<path d="${path}"`);
  expect(el("#histChart").innerHTML).toContain(`cx="${geometry.proj!.x}" cy="${geometry.proj!.y}"`);
  expect(mobile.chartGeometry(h.points, h.proj, 320, 120)!.proj!.x).toBe(308);
});

it("requires three sessions spanning seven days and handles flat and same-day points", () => {
  const single = entry(bench, [pair]);
  const entries = [single, entry(bench, [pair], day, 1), entry(bench, [pair], "2026-05-18")];
  for (const count of [1, 2, 3]) {
    const { state, meta } = fixture({ entries: entries.slice(0, count) });
    const h = mobile.history(state, bench, "e", meta);
    expect(h.proj).toBeNull();
    if (count === 3) expect(h.forecast).toMatchObject({ slope: 0, plateau: true, n: 3 });
    else expect(h.forecast).toBeNull();
    const chart = mobile.chartGeometry(h.points, null, 400, 150);
    if (count === 1) expect(chart).toBeNull();
    if (count === 2) {
      expect(chart!.points.map(p => p.x)).toEqual([38, 38]);
      expect(chart!.hi - chart!.lo).toBeCloseTo(2.32);
    }
  }
  const short = fixture({ entries: [...entries.slice(0, 2), entry(bench, [pair], "2026-05-17")] });
  expect(mobile.history(short.state, bench, "e", short.meta).forecast).toBeNull();
});

it("matches sorted record cells and chronological PR events even with out-of-order timestamps", () => {
  const { state, meta } = fixture({ entries: [
    entry(bench, [warm, { w: 65, r: 13 }], day, 3), entry(bench, [{ w: 60, r: 3 }], day, 2),
    entry(bench, [pair], day, 1), entry("Back Squat", [pair]), entry(cardio, [pair]),
  ] });
  const { rows, events } = mobile.records(state, meta);
  expect(mobile.REP_COLS).toEqual(web.REP_COLS);
  expect(events).toEqual([{ date: day, ex: bench, w: 65, prev: 60 }, { date: day, ex: bench, w: 60, prev: 30 }]);
  expect(rows.find(row => row.ex === bench)?.e1).toBe(66);
  web.renderRecords();
  const html = el("#recTable").innerHTML;
  expect([...html.matchAll(/data-ex="([^"]+)"/g)].map(m => m[1])).toEqual(rows.map(r => r.ex));
  for (const row of rows) {
    const cells = mobile.REP_COLS.map(n => row.reps[n] ? store.fmt(row.reps[n]) : "–");
    expect(html).toContain([row.ex, ...cells, `<b>${store.fmt(row.e1)}</b>`].map(v => `<td>${v}</td>`).join(""));
  }
});

it.each(["", "m", "f"])("matches lift standards, body-weight priority and rendered score for sex '%s'", sex => {
  const { state } = fixture({
    profile: { ...DEFAULTS().profile, bw: "60", sex },
    body: [{ date: day, weight: 80 }, { date: sunday, weight: 70 }],
    entries: [entry(bench, [warm, { w: 100, r: 1 }, { w: 180, r: 11 }]), entry("Pull-up", [{ w: 0, r: 1 }])],
  });
  expect(mobile.LIFTS).toEqual(web.LIFTS);
  expect(mobile.STD).toEqual(web.STD);
  const p = mobile.power(state);
  expect(p.bw).toBe(web.bodyweight());
  expect(p.missingSex).toBe(!sex);
  expect(p.done).toBe(2);
  web.renderPower(false);
  expect(p.score).toBe(el("#pwScore").textContent);
  expect(web.LEVELS[p.level!]).toBe(el("#pwLevel").textContent);
});

it("reads translated lift labels at use time", () => {
  try {
    language = "en";
    expect(mobile.LIFTS.find(l => l.key === "pull")!.label).toBe(t("stats.lift_pull"));
  } finally { language = "tr"; }
});

it("clamps future weeks and crosses year boundaries in local time", () => {
  const date = new Date(2027, 0, 1).getTime();
  expect(selectedWeek(date, 1)).toEqual({ start: new Date(2026, 11, 28), end: "2027-01-03" });
  expect(selectedWeek(date, -1).end).toBe("2026-12-27");
});

it("resets incompatible measures and hides choices for yoga and cardio", () => {
  const { meta } = fixture();
  expect(measures(meta, pose, "e")).toEqual({ options: [], metric: "sum" });
  expect(measures(meta, cardio, "sum").options).toEqual([]);
  expect(measures(meta, "Plank", "v").metric).toBe("max");
  expect(measures(meta, bench, "sum").metric).toBe("w");
  expect(measures(meta, bench, "e").metric).toBe("e");
});

it("matches web duration formatting across the minute and hour boundaries", () => {
  for (const n of [0, 1, 59.4, 59.5, 60, 65, 121, 3601]) {
    expect(fmtSec(n)).toBe(ex.fmtSec(n));
    expect(durText(n * 60000)).toBe(ex.durText(n * 60000));
  }
});
