import { expect, it } from "vitest";
import { DEFAULTS } from "@spor-defteri/core/schema";
import { sessionLoad, rankForMuscle } from "@spor-defteri/core/musclemap";
import { YOGA } from "@spor-defteri/core/library";
import { createExerciseMeta } from "../apps/mobile/src/store/exerciseMuscles";
import { ALL_GROUP } from "../apps/mobile/src/store/exerciseSearch";
import { matchingMoves, moveIndex, moveLoad, muscleParams, rankedMoves, rankText } from "../apps/mobile/src/store/moveLibrary";

it("normalizes Unicode and keeps only distinct known muscles in route order", () => {
  expect(muscleParams("Ön Omuz".normalize("NFD"), "Yan Omuz, Ön Omuz,constructor,")).toEqual(["Ön Omuz", "Yan Omuz"]);
  expect(muscleParams(["unknown"], ["İç Bacak,Göğüs"])).toEqual(["İç Bacak", "Göğüs"]);
  expect(muscleParams(undefined, "__proto__")).toEqual([]);
  const state = DEFAULTS();
  expect(rankedMoves("constructor", state, createExerciseMeta(state))).toEqual([]);
});

it("matches muscle assignments outside the group name and distinguishes hidden matches", () => {
  const state = DEFAULTS();
  const name = "Özel çekiş";
  state.custom.push({ name, group: "Sırt", need: ["cable"] });
  state.exMuscles[name] = { "İç Bacak": 0.5 };
  const find = (query: string, group = ALL_GROUP) =>
    matchingMoves(moveIndex(createExerciseMeta(state), "tr"), query, group);
  expect(find("ozel ic bacak", "Sırt").rows.map(row => row.name)).toEqual([name]);
  expect(find("ozel ic bacak", "Göğüs").rows).toEqual([]);
  state.prefs.equip = ["bench"];
  expect(find("ozel ic bacak")).toEqual({ rows: [], equipmentHidden: true });
  expect(find("zzzoooqq")).toEqual({ rows: [], equipmentHidden: false });
  expect(rankedMoves("İç Bacak", state, createExerciseMeta(state)).some(r => r.name === name)).toBe(false);
});

it("uses core ranking, including usage, and reports shares for the full list", () => {
  const state = DEFAULTS();
  const meta = createExerciseMeta(state);
  const names = meta.discoverableEx().filter(e => e.group !== YOGA).map(e => e.name);
  const name = rankForMuscle("Göğüs", names, meta.musclesOf).at(-1)!.name;
  state.entries.push({ ex: name }, { ex: name });
  const rows = rankedMoves("Göğüs", state, meta);
  expect(rows).toEqual(rankForMuscle("Göğüs", names, meta.musclesOf, { [name]: 2 }));
  expect(rows.some(row => row.kind === "kanit")).toBe(true);
  expect(rows.every(row => rankText(row).includes("1 set") === (row.w < 0.999))).toBe(true);
});

it("keeps the tier colors and legend in sync with core as sets change", () => {
  const state = DEFAULTS();
  const meta = createExerciseMeta(state);
  const name = rankedMoves("Göğüs", state, meta)[0].name;
  for (const sets of [1, 5, 9, 15]) {
    const load = sessionLoad([{ ex: name, sets }], meta.musclesOf);
    const { tiers, legend } = moveLoad(name, sets, meta);
    expect(legend.flatMap(r => r.muscles).sort()).toEqual(Object.keys(load).sort());
    for (const [m, row] of Object.entries(load)) {
      expect(tiers[m]).toBe("g-" + row.tier);
      expect(legend.find(r => r.muscles.includes(m))?.color).toBe(tiers[m]);
    }
  }
});
