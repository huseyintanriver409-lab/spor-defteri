import { describe, expect, it } from "vitest";
import { DEFAULTS } from "@spor-defteri/core/schema";
import { groupLabel, LIB } from "@spor-defteri/core/library";
import { cloneForReact } from "../apps/mobile/src/store/cloneForReact.ts";
import {
  ALL_GROUP,
  filterExercises,
  prepareExerciseOptions,
  type ExerciseOption,
} from "../apps/mobile/src/store/exerciseSearch.ts";
import { completeLiveSet, startLiveSession, addExerciseToLive } from "../apps/mobile/src/store/f1Actions.ts";
import { createTapGuard } from "../apps/mobile/src/store/tapGuard.ts";

describe("cloneForReact", () => {
  it("gives React new references after an in-place set log and isolates the previous render", () => {
    const state = DEFAULTS();
    startLiveSession(state, null, 1_000);
    addExerciseToLive(state, "Back Squat", 3);
    completeLiveSet(state, { ex: "Back Squat", w: 60, r: 5, t: "w" }, 2_000);
    const before = cloneForReact(state);

    completeLiveSet(state, { ex: "Back Squat", w: 100, r: 5 }, 3_000);
    const after = cloneForReact(state);

    expect(after.entries).not.toBe(before.entries);
    expect(after.entries[0]).not.toBe(before.entries[0]);
    expect(after.live).not.toBe(before.live);
    expect(before.entries[0].sets).toHaveLength(1);
    expect(after.entries[0].sets).toHaveLength(2);
    expect(after).toEqual(state);
  });

  it("keeps live null when there is no session", () => {
    expect(cloneForReact(DEFAULTS()).live).toBeNull();
  });
});

describe("prepareExerciseOptions", () => {
  const seen = new Set<string>();
  const raw: ExerciseOption[] = Object.entries(LIB).flatMap(([group, names]) =>
    names
      .filter(n => !seen.has(n) && seen.add(n))
      .map(name => ({ name, group, isCustom: false, isFav: name === "Back Squat" })),
  );

  it("returns the same results and order as the unprepared path", () => {
    const prepared = prepareExerciseOptions(raw, "tr");
    const group = raw[0].group;
    for (const query of ["", "ben", "squat bar", "SIRT", groupLabel(group), "yokböylebirşey"]) {
      for (const groupFilter of [ALL_GROUP, group]) {
        for (const onlyFavs of [false, true]) {
          const params = { query, groupFilter, onlyFavs, lang: "tr" as const };
          expect(filterExercises(prepared, params).map(x => x.name)).toEqual(
            filterExercises(raw, params).map(x => x.name),
          );
        }
      }
    }
    expect(filterExercises(prepared, { query: "ben", groupFilter: ALL_GROUP, onlyFavs: false, lang: "tr" }).length).toBeGreaterThan(0);
  });
});

describe("prepareExerciseOptions cache", () => {
  const opt = (name: string, isFav = false, isCustom = false): ExerciseOption => ({ name, group: "Diğer", isCustom, isFav });

  it("reflects favourite, custom and language changes despite the cached catalogue", () => {
    const names = (items: ExerciseOption[], lang: "tr" | "en" = "tr") => prepareExerciseOptions(items, lang).map(x => x.name);
    expect(names([opt("Zed"), opt("Çekiş"), opt("Curl")])).toEqual(["Curl", "Çekiş", "Zed"]);
    expect(names([opt("Zed", true), opt("Çekiş"), opt("Curl")])).toEqual(["Zed", "Curl", "Çekiş"]);
    expect(names([opt("Zed"), opt("Çekiş"), opt("Curl")])).toEqual(["Curl", "Çekiş", "Zed"]);
    expect(names([opt("Zed"), opt("Çekiş"), opt("Curl"), opt("Abc", false, true)])).toEqual(["Abc", "Curl", "Çekiş", "Zed"]);
    expect(names([opt("Çz"), opt("Cz"), opt("Ça")], "tr")).toEqual(["Cz", "Ça", "Çz"]);
    expect(names([opt("Çz"), opt("Cz"), opt("Ça")], "en")).toEqual(["Ça", "Cz", "Çz"]);
  });
});

describe("createTapGuard", () => {
  it("drops a double tap but accepts the next deliberate tap", () => {
    const accept = createTapGuard(400);
    expect(accept(1_000)).toBe(true);
    expect(accept(1_150)).toBe(false);
    expect(accept(1_400)).toBe(true);
  });

  it("does not lock up when the device clock moves backwards", () => {
    const accept = createTapGuard(400);
    expect(accept(10_000)).toBe(true);
    expect(accept(5_000)).toBe(true);
  });
});
