import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { DEFAULTS } from "@spor-defteri/core/schema";
const env = vi.hoisted(() => {
  const nodes = new Map<string, any>();
  const node = (key: string): any => {
    if (!nodes.has(key)) nodes.set(key, {
      value: "", _html: "", style: {}, classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
      querySelectorAll: () => [], setAttribute() {}, scrollIntoView() {},
      get innerHTML() { return this._html; },
      set innerHTML(html: string) {
        this._html = html;
        // Minimal form surface: rendering the current exercise replaces its inputs.
        if (key === "#fBody") for (const match of html.matchAll(/id="(f_[wr])"[^>]*value="([^"]*)"/g)) node("#" + match[1]).value = match[2];
      },
    });
    return nodes.get(key);
  };
  return { node, nodes };
});
vi.mock("../apps/web/src/app/store.js", async () => ({
  ...await import("@spor-defteri/core/library"),
  state: DEFAULTS(), $: env.node, esc: String, fmt: String, ic: () => "", save: vi.fn(),
  toast: vi.fn(), uid: () => "id", ask: vi.fn(), setState: vi.fn(),
}));
vi.mock("../apps/web/src/app/ui.js", () => Object.fromEntries([
  "buzz", "closeSheet", "keepAwake", "openPicker", "openSheet", "refreshAll", "sheetHead", "showTab", "undoable",
].map(k => [k, vi.fn()])));
vi.mock("../apps/web/src/app/log.js", () => ({ barFor: () => 0, bestOf: () => ({ n: 1, w: 20, e: 25 }), bestSecOf: () => 10 }));
vi.mock("../apps/web/src/app/programs.js", async () => {
  // @ts-expect-error App modules are JavaScript; exercised through Vitest.
  const { state } = await import("../apps/web/src/app/store.js");
  const { exerciseRestSeconds } = await import("@spor-defteri/core/rest");
  // @ts-expect-error App modules are JavaScript; exercised through Vitest.
  const { isYoga } = await import("../apps/web/src/app/exercises.js");
  return { at: vi.fn(), defaultInc: () => 2, defaultStep: () => 2, exPref: (ex: string, k: string) => state.exPrefs[ex]?.[k],
    overloadStep: () => 2, stepFor: () => 2, ssLabels: (items: unknown[]) => items.map(() => ""),
    restFor: (ex: string) => exerciseRestSeconds({ ex, yoga: isYoga(ex) }, state.rest, state.restAuto, state.exPrefs[ex]?.rest) };
});
vi.mock("../apps/web/src/app/tools.js", () => ({
  PLATES: [], audio: null, beep: vi.fn(), mmss: String, pfmt: String, plateText: String,
  platesFor: () => ({ used: [], rest: 0 }), renderFocusRest: vi.fn(), setAudio: vi.fn(), startTimer: vi.fn(), stopTimer: vi.fn(),
}));
vi.mock("../apps/web/src/app/cloud.js", () => ({ runCal: vi.fn(), runSync: vi.fn() }));
vi.mock("../apps/web/src/app/streak.js", () => ({ celebrateStreak: vi.fn() }));
// @ts-expect-error App modules are JavaScript; exercised through Vitest.
import { state, toast, ask } from "../apps/web/src/app/store.js";
// @ts-expect-error App modules are JavaScript; exercised through Vitest.
import { checkStaleWorkout, renderFocus, toggleHold, hold, fDraft, completeSet, openExPrefs, resetHold, finishHold, addFocusExercise, finishWorkout, removeDoneSet, startQuickWorkout, workDone } from "../apps/web/src/app/live.js";
// @ts-expect-error App modules are JavaScript; exercised through Vitest.
import { startTimer } from "../apps/web/src/app/tools.js";
beforeEach(() => {
  resetHold();
  vi.stubGlobal("document", { body: { classList: { toggle() {}, remove() {} } } });
  vi.useFakeTimers(); vi.clearAllMocks(); env.nodes.clear();
  Object.assign(state, DEFAULTS(), { restAuto: false });
  for (const k in fDraft) delete fDraft[k];
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });
function start(ex: string, next = "Mountain Pose", rest?: number) {
  state.live = { start: Date.now(), date: "2026-11-10", idx: 0, items: [{ ex, sets: 1, reps: "30" }, { ex: next, sets: 1, reps: "30" }] };
  if (rest != null) state.exPrefs[ex] = { rest };
  env.node("#f_w").value = "0"; env.node("#f_r").value = "30";
  toggleHold();
}
it("runs left, right, then the next pose with three-second preparation and no rest/PR", () => {
  start("Warrior II");
  expect(hold?.phase).toBe("lead");
  vi.advanceTimersByTime(33000);
  expect(state.entries).toHaveLength(0);
  expect(state.live.sides["Warrior II"]).toBeDefined();
  expect(hold?.phase).toBe("lead");
  vi.advanceTimersByTime(33000);
  expect(state.entries[0].sets[0].sides).toHaveLength(2);
  expect(state.live.idx).toBe(1);
  expect(hold?.phase).toBe("lead");
  expect(hold?.t0).toBe(Date.now() + 3000);
  vi.advanceTimersByTime(33000);
  expect(hold).toBeNull();
  expect(state.entries).toHaveLength(2);
  expect(startTimer).not.toHaveBeenCalled();
  expect(state.live.prs || 0).toBe(0);
});
it.each([0, 45])("does not auto-start sport after yoga (rest %s)", rest => {
  start("Mountain Pose", "Plank", rest);
  vi.advanceTimersByTime(33000);
  expect(hold).toBeNull();
  expect(state.live.idx).toBe(1);
  if (rest) expect(startTimer).toHaveBeenCalledWith(rest);
  else expect(startTimer).not.toHaveBeenCalled();
});
it("preserves sport timed rest and PR", () => {
  start("Plank"); vi.advanceTimersByTime(33000);
  expect(hold).toBeNull(); expect(startTimer).toHaveBeenCalledWith(90);
  expect(state.live.prs).toBe(1);
  expect(toast).toHaveBeenCalledWith(expect.any(String), "trophy");
});
it("manual yoga save automatically starts another hold", () => {
  state.live = { start: Date.now(), date: "2026-11-10", idx: 0, items: [{ ex: "Mountain Pose", sets: 2 }] };
  env.node("#f_w").value = "0"; env.node("#f_r").value = "30";
  completeSet(); expect(hold?.phase).toBe("lead"); expect(startTimer).not.toHaveBeenCalled();
});
it("saves and clears explicit zero in the existing preference form", () => {
  const it = { ex: "Mountain Pose", sets: 1, reps: "30" };
  state.live = { start: Date.now(), date: "2026-11-10", idx: 0, items: [it] };
  openExPrefs(it);
  env.node("#xpSets").value = "1"; env.node("#xpReps").value = "30";
  env.node("#xpRest").value = "0"; env.node("#xpSave").onclick();
  expect(state.exPrefs[it.ex].rest).toBe(0);
  openExPrefs(it); env.node("#xpRest").value = ""; env.node("#xpSave").onclick();
  expect(state.exPrefs[it.ex]?.rest).toBeUndefined();
});

it('B1: ignores ended and replaced workouts', () => {
 start('Mountain Pose'); state.live = null;
 expect(() => completeSet()).not.toThrow(); finishHold(30, true);
 expect(hold).toBeNull(); expect(state.entries).toHaveLength(0);
 start('Mountain Pose'); state.live = { ...state.live };
 vi.advanceTimersByTime(33000);
 expect(hold).toBeNull(); expect(state.entries).toHaveLength(0);
});
it('B2: blocks adding and rejects removed exercise', () => {
 start('Mountain Pose'); addFocusExercise();
 expect(state.live.items).toHaveLength(2);
 state.live.items.splice(0, 1); vi.advanceTimersByTime(33000);
 expect(hold).toBeNull(); expect(state.entries).toHaveLength(0);
});

it('B1: finishing clears hold immediately', async () => {
 start('Mountain Pose'); vi.mocked(ask).mockResolvedValueOnce(true);
 vi.stubGlobal('document', { body: { classList: { remove() {}, toggle() {} } } });
 env.node('#focus').classList.contains = () => true;
 try { await finishWorkout(); expect(hold).toBeNull(); expect(state.live).toBeNull(); }
 finally { vi.unstubAllGlobals(); }
});
it('B2: deleting earlier item preserves held exercise; deleting held item stops it', async () => {
 start('Mountain Pose'); resetHold();
 const previous = state.live.items[0]; state.live.idx = 1; toggleHold();
 vi.mocked(ask).mockResolvedValueOnce(true);
 openExPrefs(previous); await env.node('#xpRemove').onclick();
 expect(state.live.idx).toBe(0); expect(hold.item).toBe(state.live.items[0]);
 vi.mocked(ask).mockResolvedValueOnce(true);
 openExPrefs(state.live.items[0]); await env.node('#xpRemove').onclick();
 expect(hold).toBeNull();
});

it("early manual hold completion advances to the next yoga pose", () => {
 start("Mountain Pose", "Child's Pose");
 vi.advanceTimersByTime(13000); toggleHold();
 expect(state.entries[0].sets[0].sec).toBe(10);
 expect(state.live.idx).toBe(1); expect(hold?.phase).toBe("lead");
 expect(hold.item.ex).toBe("Child's Pose");
 expect(startTimer).not.toHaveBeenCalled();
});
it("early manual plank completion preserves sport behavior", () => {
 start("Plank", "Child's Pose");
 vi.advanceTimersByTime(13000); toggleHold();
 expect(state.entries[0].sets[0].sec).toBe(10);
 expect(hold).toBeNull(); expect(startTimer).toHaveBeenCalledWith(90);
});
it("deletes immediately without confirmation and restores through undo", async () => {
 // @ts-expect-error App modules are JavaScript; exercised through Vitest.
 const { undoable } = await import("../apps/web/src/app/ui.js");
 state.live = { start: Date.now(), date: "2026-11-10", idx: 0, items: [{ ex: "Mountain Pose", sets: 1 }] };
 const entry = { id: "e", date: state.live.date, ex: "Mountain Pose", sets: [{ sec: 30 }] };
 state.entries = [entry];
 await removeDoneSet(0);
 expect(ask).not.toHaveBeenCalled(); expect(state.entries).toHaveLength(0);
 expect(undoable).toHaveBeenCalledOnce();
 vi.mocked(undoable).mock.calls[0][1]();
 expect(state.entries).toEqual([entry]); expect(entry.sets).toEqual([{ sec: 30 }]);
});
it("quick flow uses its generated target and preserves earlier daily practice", () => {
 vi.stubGlobal("document", { body: { classList: { add() {}, toggle() {} } } });
 try {
  state.entries = [{ id: "prior", date: new Date().toLocaleDateString("sv-SE"), ex: "Mountain Pose", sets: [{ sec: 99 }] }];
  startQuickWorkout([{ ex: "Mountain Pose", sets: 1, reps: "40", rest: 0 }]);
  expect(workDone(state.live.items[0])).toBe(0);
  expect(env.node("#f_r").value).toBe("40");
  completeSet();
  expect(workDone(state.live.items[0])).toBe(1);
  expect(state.entries[0].sets.map((s: any) => s.sec)).toEqual([99, 40]);
 } finally { vi.unstubAllGlobals(); }
});

// @ts-expect-error JavaScript app surface.
import { buzz, keepAwake } from "../apps/web/src/app/ui.js";
// @ts-expect-error JavaScript app surface.
import { cancelHold } from "../apps/web/src/app/live.js";
it("Y1/Y2: side and pose transitions differ, wake stays on through flow and releases at end", () => {
  start("Warrior II");
  vi.advanceTimersByTime(33000);
  expect(buzz).toHaveBeenCalledWith([20, 40, 20, 40, 20]);
  expect(keepAwake).not.toHaveBeenCalledWith(false);
  vi.advanceTimersByTime(33000);
  expect(buzz).toHaveBeenCalledWith([40, 60, 40]);
  expect(keepAwake).not.toHaveBeenCalledWith(false);
  vi.advanceTimersByTime(33000);
  expect(keepAwake).toHaveBeenLastCalledWith(false);
});
it("Y2: cancelling preparation releases wake lock", () => {
  start("Mountain Pose"); cancelHold();
  expect(hold).toBeNull(); expect(keepAwake).toHaveBeenLastCalledWith(false);
});

it("finishes, notifies, syncs and celebrates even when summary rendering throws", async () => {
 // @ts-expect-error JavaScript app surface.
 const { openSheet, showTab } = await import("../apps/web/src/app/ui.js");
 // @ts-expect-error JavaScript app surface.
 const { runSync, runCal } = await import("../apps/web/src/app/cloud.js");
 // @ts-expect-error JavaScript app surface.
 const { celebrateStreak } = await import("../apps/web/src/app/streak.js");
 state.live = { start: Date.now(), date: "day", sessionId: "current", idx: 0, items: [{ ex: "Deadlift", sets: 1 }] };
 state.entries = [{ id: "e", date: "day", ex: "Deadlift", sets: [{ r: 8, sid: "current" }] }];
 vi.mocked(ask).mockResolvedValueOnce(true);
 vi.mocked(openSheet).mockImplementationOnce(() => { throw new Error("summary failure"); });
 const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
 vi.stubGlobal("document", { body: { classList: { remove() {}, toggle() {} } } });
 try {
  await expect(finishWorkout()).resolves.toBeUndefined();
  expect(state.live).toBeNull(); expect(state.sessions).toHaveLength(1);
  expect(showTab).toHaveBeenCalledWith("home");
  vi.advanceTimersByTime(2500);
  expect(toast).toHaveBeenCalled(); expect(runSync).toHaveBeenCalledWith(false); expect(runCal).toHaveBeenCalledWith(false);
  expect(celebrateStreak).toHaveBeenCalledOnce();
 } finally { vi.unstubAllGlobals(); warning.mockRestore(); }
});

it("modern live progress excludes earlier same-day workouts like the plan and summary", () => {
 state.live = { date: "day", sessionId: "second", items: [{ ex: "Deadlift", sets: 3 }], idx: 0 };
 state.entries = [{ id: "e", date: "day", ex: "Deadlift", sets: [{ r: 8 }, { r: 8, sid: "first" }, { r: 8, sid: "second" }] }];
 expect(workDone(state.live.items[0])).toBe(1);
 state.entries[0].sets.shift();
 expect(workDone(state.live.items[0])).toBe(1);
});

it("auto-finishes stale workouts once and schedules both syncs", async () => {
  const now = Date.now(), start = now - 170 * 3600000;
  state.live = { start, date: "2026-11-10", items: [], sessionId: "stale", lastSetAt: start + 600000 };
  state.entries = [{ id: "e", date: "2026-11-10", ex: "Mountain Pose", sets: [{ sid: "stale", sec: 30 }] }];
  checkStaleWorkout(now);
  expect(state.live).toBeNull();
  expect(state.active).toBeNull();
  expect(state.sessions).toHaveLength(1);
  expect(state.sessions[0].end).toBe(start + 900000);
  checkStaleWorkout(now);
  expect(state.sessions).toHaveLength(1);
  vi.advanceTimersByTime(1000);
  // @ts-expect-error App module exercised through Vitest.
  const { runSync, runCal } = await import("../apps/web/src/app/cloud.js");
  expect(runSync).toHaveBeenCalledWith(false);
  expect(runCal).toHaveBeenCalledWith(false);
});
it("auto-closes empty workouts without writing sessions", () => {
  state.live = { start: Date.now() - 7200000, date: "2026-11-10", items: [] };
  checkStaleWorkout();
  expect(state.live).toBeNull();
  expect(state.sessions).toHaveLength(0);
});
it("highlights finish controls when every target set is complete without blocking extra sets", () => {
  state.live = { start: Date.now() - 60000, date: "2026-11-10", sessionId: "done", items: [{ ex: "Mountain Pose", sets: 1, reps: "30" }], idx: 0 };
  state.entries = [{ id: "e", date: "2026-11-10", ex: "Mountain Pose", sets: [{ sid: "done", sec: 30 }] }];
  renderFocus();
  expect(env.node("#fBody").innerHTML).toContain("fFinishReady");
  expect(env.node("#fComplete").classList.contains("hidden")).toBe(false);
});
