import { expect, it } from "vitest";
import { computeAutoEndTime, isLiveStale, resolveStaleLive, LIVE_IDLE_TIMEOUT_MS as idle } from "@spor-defteri/core/live-timeout";
const minute = 60000, start = Date.UTC(2026, 10, 25, 23);
const live = { start, date: "2026-11-25" };
const entries = [{ id: "a", ex: "Row", date: live.date, ts: start + 20 * minute, sets: [{ sid: "current" }] }];
it("expires at exactly two hours of inactivity", () => {
 expect(isLiveStale(live, [], start + idle - 1)).toBe(false);
 expect(isLiveStale(live, [], start + idle)).toBe(true);
 expect(resolveStaleLive(live, [], start + idle - 1)).toBeNull();
});
it("uses recent activity across midnight", () => {
 expect(isLiveStale({ ...live, lastActivity: start + 90 * minute }, [], start + 180 * minute)).toBe(false);
});
it("bounds a 170-hour legacy workout using recorded timestamps", () => {
 expect(resolveStaleLive(live, entries, start + 170 * 60 * minute)).toEqual({ hasSets: true, end: start + 25 * minute, durationMs: 25 * minute });
});
it("estimates legacy duration when timestamps are unreasonable or absent", () => {
 expect(computeAutoEndTime(live, [{ ...entries[0], ts: start + 10 * 60 * minute, sets: Array(10).fill({}) }], start + 170 * 60 * minute)).toBe(start + 35 * minute);
});
it("closes empty workouts without a duration record", () => {
 expect(resolveStaleLive(live, [], start + idle)?.hasSets).toBe(false);
});
it("prefers last activity, then last set, and caps end at now", () => {
 expect(isLiveStale({ ...live, lastActivity: start + idle, lastSetAt: start }, entries, start + idle)).toBe(false);
 expect(computeAutoEndTime({ ...live, lastSetAt: start }, [], start + minute)).toBe(start + minute);
 expect(computeAutoEndTime({ ...live, lastSetAt: start + 30 * minute }, entries, start + idle)).toBe(start + 35 * minute);
});
it("excludes other same-day sessions", () => {
 expect(resolveStaleLive({ ...live, sessionId: "other" }, entries, start + idle)?.hasSets).toBe(false);
});
it("ignores earlier warmup sets in legacy quickBase fallback", () => {
 const withWarmup = [{ id: "a", ex: "Row", date: live.date, ts: start - 10 * minute, sets: [{ t: "w" }, { t: "" }] }];
 expect(resolveStaleLive({ ...live, quickBase: { Row: 1 } }, withWarmup, start + idle)?.hasSets).toBe(false);
});
