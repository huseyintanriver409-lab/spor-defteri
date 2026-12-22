import { expect, it } from "vitest";
import { CARDIO, LIB, YOGA } from "@spor-defteri/core/library";
import { DEFAULTS } from "@spor-defteri/core/schema";
import { programsWithMap } from "../apps/mobile/src/components/programs/mapAvailability";
import { createExerciseMeta } from "../apps/mobile/src/store/exerciseMuscles";
import { programWeek } from "../apps/mobile/src/store/progressStats";

const now = new Date(2026, 4, 11, 12);
const program = (id: string, name: string, ex: string, sets = 3) =>
  ({ id, name, items: [{ ex, sets }] });
const bench = "Bench Press (Barbell)";

it("yoga, kardiyo, sıfır set ve boş kas atamasında düğmeyi gizler", () => {
  const state = DEFAULTS();
  state.programs = [
    program("a", "Yoga", LIB[YOGA][0]), program("b", "Kardiyo", LIB[CARDIO][0]),
    program("c", "Boş", bench, 0), program("d", "Güç", bench),
  ];
  expect([...programsWithMap(state, createExerciseMeta(state), now)]).toEqual(["d"]);
  state.exMuscles[bench] = {};
  expect(programsWithMap(state, createExerciseMeta(state), now).size).toBe(0);
});

it.each([undefined, "2026-05-10", "2026-05-12", "2026-05-13"])(
  "gruptaki tüm kartlar için döngü ve bitiş tarihi programWeek ile uyumlu (%s)", until => {
    const state = DEFAULTS();
    state.programs = [program("a", "AB · A", LIB[YOGA][0]), program("b", "AB · B", bench)];
    const meta = createExerciseMeta(state);
    expect(programsWithMap(state, meta, now)).toEqual(new Set(["a", "b"]));
    Object.assign(state.plan, {
      mode: "rot", rot: ["a", "b"], anchor: "2026-05-11", until,
      days: { MO: { prog: "a" }, WE: { prog: "b" } },
    });
    const ids = programsWithMap(state, meta, now);
    for (const { id } of state.programs) {
      expect(ids.has(id)).toBe(Object.keys(programWeek(state, id, meta, now)?.load ?? {}).length > 0);
    }
  },
);
