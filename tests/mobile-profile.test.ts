import { expect, it } from "vitest";
import { DEFAULTS, stampChanges, takeSnapshot } from "@spor-defteri/core/schema";
import { bodyweight } from "../apps/mobile/src/store/progressStats";
import { baselinePatch, baselineProgress, measurementPatch, saveMeasurement, toggle } from "../apps/mobile/src/store/profileActions";

it("merges entered values only, including zero or negative reach", () => {
  const state = DEFAULTS();
  state.profile.bw = "70";
  const date = "2024-02-29";
  state.body = [{ date, weight: 82, waist: 90, reach: -4, custom: true }, { date: "2024-01-01", weight: 84 }];
  saveMeasurement(state, measurementPatch(date, { weight: " ", fat: "17,5", reach: "0" })!);
  expect(state.body[0]).toEqual({ date, weight: 82, waist: 90, reach: 0, fat: 17.5, custom: true });
  saveMeasurement(state, measurementPatch("2024-03-01", { reach: "-3,5" })!);
  expect(state.body[2]).toEqual({ date: "2024-03-01", reach: -3.5 });
  expect(bodyweight(state)).toBe(82);
  const snap = takeSnapshot(state);
  state.body = state.body.filter(row => row.date !== date);
  stampChanges(state, snap);
  expect(state.deleted).toContainEqual(expect.objectContaining({ c: "body", k: date }));
  expect(bodyweight(state)).toBe(84);
});

it("rejects empty, invalid and partial measurement submissions", () => {
  expect(measurementPatch("2025-02-29", { arm: "20" })).toBeNull();
  for (const value of ["", "-1", "0", "1.2.3", "Infinity", "4kg"]) {
    expect(measurementPatch("2025-02-28", { weight: value })).toBeNull();
  }
  expect(measurementPatch("2025-02-28", { weight: "80", fat: "oops" })).toBeNull();
});

it("updates only the selected baseline and keeps unchanged dates", () => {
  const s = DEFAULTS();
  const day = "2025-03-03", later = "2025-03-05";
  baselinePatch(s, { ex: "Plank", sec: "45" }, day);
  baselinePatch(s, { ex: "Squat", w: "70,5", r: "5" }, day);
  baselinePatch(s, { ex: "Plank", sec: 45 }, later);
  expect(s.baseline.Plank.date).toBe(day);
  expect(baselinePatch(s, { ex: "Squat" }, later)).toBe(false);
  expect(s.baseline.Squat.w).toBe(70.5);
  baselinePatch(s, { ex: "Squat", w: 75, r: 5 }, later);
  expect(s.baseline.Squat.date).toBe(later);
  s.entries.push({ ex: "Plank", date: later, sets: [{ sec: 60 }] }, { ex: "Squat", date: day, sets: [{ w: 85 }] });
  const rows = baselineProgress(s, "tr");
  expect(rows.map(r => r.ex)).toEqual(["Plank", "Squat"]);
  expect(rows[0].diffSec).toBe(15);
  expect(rows[1].now).toBeNull();
});

it("creates a fresh selection even when clearing the last filter", () => {
  const old = ["bench"];
  expect(toggle(old, "bench")).toEqual([]);
  expect(toggle(old, "band")).toEqual(["bench", "band"]);
  expect(old).toEqual(["bench"]);
});
