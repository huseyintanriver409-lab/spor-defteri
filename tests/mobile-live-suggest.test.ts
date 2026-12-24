import { describe, expect, it } from "vitest";
import { liveSuggest } from "../apps/mobile/src/store/liveSuggest";
import type { WorkSet } from "@spor-defteri/core/training";

const session = { date: "2026-12-24", sessionId: "now" };
const item = { ex: "Bench Press", sets: 2, reps: "8-12" };
const row = (sets: WorkSet[], date = "2026-12-21") => ({ id: "a", ex: item.ex, date, sets });
const top = { w: 60, r: 12 };

describe("liveSuggest", () => {
  it("starts empty at the program minimum and ignores future entries", () => {
    expect(liveSuggest(item, session, { entries: [row([top], "2026-12-25")] }).input)
      .toEqual({ weight: 0, amount: 8, rir: 2 });
  });

  it("uses baseline only until a previous date exists", () => {
    const baseline = { [item.ex]: { date: "2026-12-01", w: 45, r: 12 } };
    expect(liveSuggest(item, session, { entries: [], baseline }))
      .toMatchObject({ fromBase: true, weight: 45, reason: null, sets: [{ w: 45, r: 12 }] });
    const entries = [row([{ t: "w", w: 20 }, top, top]), row([{ w: 30 }], "2026-12-11")];
    expect(liveSuggest(item, session, { entries, baseline }))
      .toMatchObject({ fromBase: false, sets: [top, top], reason: "top", weight: 62.5 });
  });

  it.each([
    ["Goblet Squat", 2], ["Kettlebell Deadlift", 2], ["Squat", 5],
    ["Leg Press", 5], ["Bench Press", 2.5], ["Dumbbell Bench Press", 2],
  ])("matches web progression for %s", (ex, increment) => {
    const entries = [{ ...row([top, top]), ex }];
    expect(liveSuggest({ ...item, ex }, session, { entries }).increment).toBe(increment);
  });

  it("respects custom increments, RIR and cardio", () => {
    const easy = { w: 40, r: 8, rir: 3 };
    const entries = [row([easy, easy])];
    expect(liveSuggest(item, session, { entries, inc: 1.25, step: 5 })).toMatchObject({ reason: "easy", weight: 41.25, weightStep: 5 });
    expect(liveSuggest(item, session, { entries, cardio: true }).reason).toBeNull();
    expect(liveSuggest(item, session, { entries: [row([easy, { w: 40, rir: 0, r: 6 }])] }))
      .toMatchObject({ reason: "hard", weight: 40 });
  });

  it("uses only the current session's last working set for input", () => {
    const today = row([{ ...top, sid: "old" }, { t: "w", w: 20, sid: "now" }], session.date);
    const entries = [today, row([top, top])];
    expect(liveSuggest(item, session, { entries }).input.weight).toBe(62.5);
    today.sets.push({ w: 55, r: 9, rir: 1, sid: "now" }, { ...top, sid: "old" });
    expect(liveSuggest(item, session, { entries })).toMatchObject({
      weight: 62.5, input: { weight: 55, amount: 9, rir: 1 },
    });
    expect(liveSuggest(item, { date: session.date, entryBase: { a: 4 } }, { entries }).input.weight).toBe(62.5);
  });

  it("adds five seconds to the longest target set except for yoga or missed targets", () => {
    const timed = { ...item, reps: "30" };
    const options = { entries: [row([{ sec: 35 }, { sec: 30 }, { sec: 90 }])], timed: true };
    expect(liveSuggest(timed, session, options)).toMatchObject({ amount: 40, reason: "time" });
    expect(liveSuggest(timed, session, { ...options, yoga: true }).amount).toBe(30);
    expect(liveSuggest(timed, session, { timed: true, entries: [row([{ sec: 29 }, { sec: 40 }])] }).amount).toBe(30);
    expect(liveSuggest({ ...timed, reps: "" }, session, { timed: true, entries: [] }).amount).toBe(30);
  });
});
