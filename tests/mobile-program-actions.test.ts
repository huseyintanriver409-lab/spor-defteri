import { afterEach, describe, expect, it } from "vitest";
import { ymd } from "@spor-defteri/core/dates";
import { setLangPref } from "@spor-defteri/core/i18n";
import { DEFAULTS, mergeStates, stampChanges, takeSnapshot, type State } from "@spor-defteri/core/schema";
import { startLiveSession } from "../apps/mobile/src/store/f1Actions.ts";
import {
  applyPreset,
  copyProgram,
  deleteProgram,
  isProgramInPlan,
  moveProgramItem,
  presetPlanSummary,
  removeProgramItem,
  restoreProgram,
  saveProgram,
  ssLabels,
  todaysProgramId,
} from "../apps/mobile/src/store/programActions.ts";

// 2026-05-11 pazartesi
const MON = new Date(2026, 4, 11, 10, 0, 0).getTime();
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const prog = (id: string, ex = "Back Squat") => ({
  id,
  name: id.toUpperCase(),
  selectedDate: "2026-05-01",
  items: [{ ex, sets: 3, reps: "5" }],
});
const save = (state: State, input: Parameters<typeof saveProgram>[1]) => {
  const res = saveProgram(state, input, MON);
  if (!res.ok) throw new Error(res.error);
  return state.programs.find(p => p.id === res.id)!;
};

afterEach(() => setLangPref("tr"));

describe("saveProgram", () => {
  it("cleans a new program the way the web editor does", () => {
    const state = DEFAULTS();
    const p = save(state, {
      name: "  İtiş  ",
      items: [
        { ex: "   ", sets: 3 },
        { ex: " Bench Press (Barbell) ", sets: "4", reps: " 8-10 ", ss: true },
        { ex: "Benim Hareketim", sets: 0, ss: true },
        { ex: "Benim Hareketim", sets: 2.7, reps: "12", ss: false },
        { ex: "Deadlift", sets: "" },
      ],
    });
    expect(p).toStrictEqual({
      id: p.id,
      name: "İtiş",
      selectedDate: "2026-05-11",
      items: [
        { ex: "Bench Press (Barbell)", sets: 4, reps: "8-10" },
        { ex: "Benim Hareketim", sets: 1, reps: "", ss: true },
        { ex: "Benim Hareketim", sets: 2, reps: "12" },
        { ex: "Deadlift", sets: 1, reps: "" },
      ],
    });
    expect(state.custom).toEqual([{ name: "Benim Hareketim", group: "Diğer" }]);
  });

  it("returns an error code and leaves the state untouched", () => {
    const state = DEFAULTS();
    state.programs.push(prog("a"));
    const before = clone(state);
    expect(saveProgram(state, { name: "  ", items: [{ ex: "Yeni", sets: 1 }] }, MON)).toEqual({ ok: false, error: "name_req" });
    expect(saveProgram(state, { name: "X", items: [{ ex: " ", sets: 1 }] }, MON)).toEqual({ ok: false, error: "ex_req" });
    expect(saveProgram(state, { id: "yok", name: "X", items: [{ ex: "Yeni", sets: 1 }] }, MON)).toEqual({ ok: false, error: "not_found" });
    expect(state).toEqual(before);
  });

  it("keeps other program fields on edit, drops extra item fields and marks a rename as sticky", () => {
    const state = DEFAULTS();
    state.programs.push({ ...prog("a"), note: "saklanmalı", startDate: "2026-04-01", items: [{ ex: "Back Squat", sets: 3, reps: "5", kg: 80 }] });
    const original = state.programs[0];

    const same = save(state, { id: "a", name: "A", items: original.items });
    expect(same).toStrictEqual({
      id: "a",
      name: "A",
      selectedDate: "2026-05-01",
      items: [{ ex: "Back Squat", sets: 3, reps: "5" }],
      note: "saklanmalı",
      startDate: "2026-04-01",
      customName: false,
    });
    expect(same).not.toBe(original);
    expect(state.programs).toHaveLength(1);

    expect(save(state, { id: "a", name: "Bacak", items: same.items }).customName).toBe(true);
    expect(save(state, { id: "a", name: "Bacak", items: same.items }).customName).toBe(true);
  });

  it("keeps a preset program recognised until the user really renames it, in either language", () => {
    const state = DEFAULTS();
    const [idA] = applyPreset(state, "ust-alt", 4, false, MON)!.ids;
    const trName = state.programs[0].name;

    setLangPref("en");
    // web formu görünen (İngilizce) adla açılır; kullanıcı ada dokunmadan kaydeder
    const enName = "Upper / Lower · Upper";
    const saved = save(state, { id: idA, name: enName, items: [{ ex: "Pull-up", sets: 3 }] });
    expect(trName).not.toBe(enName);
    expect(saved.lib).toBe("ust-alt");
    expect(saved.customName).toBe(false);
    expect(applyPreset(state, "ust-alt", 4, false, MON)!.added).toEqual([]);

    expect(save(state, { id: idA, name: "Benim Üst", items: saved.items }).customName).toBe(true);
    expect(applyPreset(state, "ust-alt", 4, false, MON)!.added).toHaveLength(1);
  });
});

describe("copy, delete, restore", () => {
  it("copies like the web: new id, translated suffix, no preset link, detached items", () => {
    const state = DEFAULTS();
    state.programs.push({ ...prog("a"), lib: "x", customName: true, items: [{ ex: "Back Squat", sets: 3 }] });
    const copy = copyProgram(state, "a", MON)!;
    expect(copy).toStrictEqual({
      id: copy.id,
      selectedDate: "2026-05-11",
      name: "A (kopya)",
      items: [{ ex: "Back Squat", sets: 3, reps: "" }],
    });
    expect(copy.id).not.toBe("a");
    copy.items[0].sets = 9;
    expect(state.programs[0].items[0].sets).toBe(3);
    expect(copyProgram(state, "yok", MON)).toBeNull();
  });

  it("clears the fixed plan and active program, then restores all of it", () => {
    const state = DEFAULTS();
    state.programs.push(prog("a"), prog("b"), prog("c"));
    state.plan = { ...state.plan, days: { MO: { prog: "b", time: "07:00" }, TH: { prog: "c" } } };
    state.active = "b";
    const before = clone(state);
    const planRef = state.plan;

    expect(isProgramInPlan(state, "b")).toBe(true);
    expect(isProgramInPlan(state, "a")).toBe(false);
    const undo = deleteProgram(state, "b", MON)!;
    expect(state.programs.map(p => p.id)).toEqual(["a", "c"]);
    expect(state.plan.days).toEqual({ TH: { prog: "c" } });
    expect(state.plan).not.toBe(planRef);
    expect(state.active).toBeNull();

    expect(restoreProgram(state, undo)).toBe(true);
    expect(state).toEqual(before);
    expect(restoreProgram(state, undo)).toBe(false);
    expect(state.programs).toHaveLength(3);
    expect(deleteProgram(state, "yok", MON)).toBeNull();
  });

  it("drops from a rotating plan and empties it when the rotation runs out", () => {
    const state = DEFAULTS();
    state.programs.push(prog("a"), prog("b"));
    state.plan = {
      ...state.plan,
      mode: "rot",
      rot: ["a", "b"],
      anchor: "2026-05-11",
      shift: 0,
      days: { MO: { prog: "a" }, WE: { prog: "b" }, FR: { prog: "a" } },
    };
    const before = clone(state.plan);

    const first = deleteProgram(state, "a", MON)!;
    expect(state.plan.rot).toEqual(["b"]);
    expect(Object.values(state.plan.days).map((d: any) => d.prog)).toEqual(["b", "b", "b"]);
    const second = deleteProgram(state, "b", MON)!;
    expect(state.plan.days).toEqual({});
    expect(state.plan.mode).toBe("fixed");

    restoreProgram(state, second);
    restoreProgram(state, first);
    expect(state.plan).toEqual(before);
    expect(state.programs.map(p => p.id)).toEqual(["a", "b"]);
  });

  it("stays deleted after merging with a stale device, and survives the merge once restored", () => {
    const state = DEFAULTS();
    state.programs.push({ ...prog("a"), u: 1 }, { ...prog("b"), u: 1 });
    const stale = clone(state);
    let snap = takeSnapshot(state);

    const undo = deleteProgram(state, "a", MON)!;
    snap = stampChanges(state, snap, MON);
    expect(mergeStates(state, stale).state.programs.map(p => p.id)).toEqual(["b"]);
    expect(mergeStates(stale, state).state.programs.map(p => p.id)).toEqual(["b"]);

    const remoteWithTombstone = clone(state);
    restoreProgram(state, undo);
    stampChanges(state, snap, MON + 1000);
    expect(mergeStates(state, remoteWithTombstone).state.programs.map(p => p.id)).toEqual(["a", "b"]);
  });
});

describe("applyPreset", () => {
  it("places a fixed rotation and keeps the previously chosen times", () => {
    const state = DEFAULTS();
    state.plan = { ...state.plan, days: { MO: { prog: "eski", time: "07:30" }, SU: { prog: "eski" } } };
    const res = applyPreset(state, "ust-alt", 4, true, MON)!;
    const [upper, lower] = res.ids;
    expect(res.added).toEqual([upper, lower]);
    expect(state.programs.map(p => p.name)).toEqual(["Üst / Alt · Üst", "Üst / Alt · Alt"]);
    expect(state.programs[0]).toMatchObject({ id: upper, lib: "ust-alt", selectedDate: "2026-05-11" });
    expect(Object.keys(state.programs[0])).toEqual(["id", "name", "selectedDate", "lib", "items"]);
    expect(state.programs[0].items[0]).toStrictEqual({ ex: "Bench Press (Barbell)", sets: 4, reps: "6-8" });
    expect(state.plan.days).toEqual({
      MO: { prog: upper, time: "07:30" },
      TU: { prog: lower, time: "19:00" },
      TH: { prog: upper, time: "19:00" },
      FR: { prog: lower, time: "19:00" },
    });
    expect(state.plan.mode).toBe("fixed");
    expect(state.goal).toBe(4);
  });

  it("starts a rotating plan and does not add the sessions twice", () => {
    const state = DEFAULTS();
    const { ids } = applyPreset(state, "baslangic-tam", 3, true, MON)!;
    const [a, b] = ids;
    expect(state.plan).toMatchObject({ mode: "rot", rot: [a, b], anchor: "2026-05-11", shift: 0 });
    expect([state.plan.days.MO.prog, state.plan.days.WE.prog, state.plan.days.FR.prog]).toEqual([a, b, a]);

    const again = applyPreset(state, "baslangic-tam", 3, true, MON)!;
    expect(again.ids).toEqual(ids);
    expect(again.added).toEqual([]);
    expect(state.programs).toHaveLength(2);
  });

  it("leaves plan and goal alone when not placing, and ignores unknown presets", () => {
    const state = DEFAULTS();
    const plan = clone(state.plan);
    expect(applyPreset(state, "ppl", 6, false, MON)!.placed).toBe(false);
    expect(state.programs).toHaveLength(3);
    expect(state.plan).toEqual(plan);
    expect(state.goal).toBe(3);
    expect(applyPreset(state, "yok", 3, true, MON)).toBeNull();
    expect(presetPlanSummary("yok", 3)).toBeNull();
  });

  it("summarises which day gets which session", () => {
    const rot = presetPlanSummary("baslangic-tam", 3)!;
    expect(rot.rotates).toBe(true);
    expect(rot.weeks.map(w => w.map(d => `${d.code}:${d.sessionName}`))).toEqual([
      ["MO:A", "WE:B", "FR:A"],
      ["MO:B", "WE:A", "FR:B"],
    ]);
    const fixed = presetPlanSummary("baslangic-tam", 2)!;
    expect(fixed).toEqual({
      rotates: false,
      weeks: [[
        { code: "MO", sessionIndex: 0, sessionName: "A" },
        { code: "TH", sessionIndex: 1, sessionName: "B" },
      ]],
    });
  });
});

describe("list helpers", () => {
  it("labels supersets and moves draft rows without mutating the input", () => {
    expect(ssLabels([{ ss: true }, { ss: true }, {}, {}, { ss: true }, { ss: true }])).toEqual(["A1", "A2", "", "B1", "B2", "B3"]);
    const rows = ["a", "b", "c"];
    expect(moveProgramItem(rows, 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveProgramItem(rows, 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveProgramItem(rows, 0, -1)).toEqual(rows);
    expect(moveProgramItem(rows, 2, 1)).toEqual(rows);
    expect(rows).toEqual(["a", "b", "c"]);
  });

  it("picks today's planned program, else the first visible one", () => {
    const state = DEFAULTS();
    expect(todaysProgramId(state, MON)).toBeNull();
    state.programs.push(prog("yoga", "Downward Dog"), prog("a"), prog("b"));
    state.custom.push({ name: "Downward Dog", group: "Yoga & Esneme" });
    state.plan = { ...state.plan, days: { MO: { prog: "b" } } };
    expect(todaysProgramId(state, MON)).toBe("b");
    expect(todaysProgramId(state, MON + 864e5)).toBe("yoga");
    state.prefs.focus = "lift";
    expect(todaysProgramId(state, MON + 864e5)).toBe("a");
  });
});

describe("moveProgramItem and removeProgramItem superset rules", () => {
  type Draft = { key: number; ex: string; ss?: boolean };
  const row = (key: number, ex: string, ss?: boolean): Draft => (ss ? { key, ex, ss: true } : { key, ex });

  it("moves an item inside its own superset group and updates ss by position", () => {
    const x = row(0, "X");
    const a = row(1, "A");
    const b = row(2, "B", true);
    const list = [x, a, b];
    const snap = clone(list);

    const moved = moveProgramItem(list, 2, -1);
    expect(moved).toEqual([row(0, "X"), row(2, "B"), row(1, "A", true)]);
    expect(moved[0]).toBe(x);
    expect(moved[1]).not.toBe(b);
    expect(moved[2]).not.toBe(a);
    expect(list).toEqual(snap);

    const pair = [row(0, "A1"), row(1, "A2", true)];
    expect(moveProgramItem(pair, 1, -1)).toEqual([row(1, "A2"), row(0, "A1", true)]);
    expect(moveProgramItem(pair, 1, -1)[0].ss).toBeUndefined();

    const triple = [row(0, "A1"), row(1, "A2", true), row(2, "A3", true)];
    const swapped = moveProgramItem(triple, 1, 1);
    expect(swapped).toEqual([row(0, "A1"), row(2, "A3", true), row(1, "A2", true)]);
    expect(swapped[0]).toBe(triple[0]);
    expect(swapped[1]).toBe(triple[2]);
    expect(swapped[2]).toBe(triple[1]);
  });

  it("detaches a boundary member moving out of its group and skips the neighboring unit", () => {
    const x = row(0, "X");
    const a = row(1, "A");
    const b = row(2, "B", true);
    const list2 = [x, a, b];
    const out2 = moveProgramItem(list2, 1, -1);
    expect(out2).toEqual([row(1, "A"), row(0, "X"), row(2, "B")]);
    expect(out2[0]).toBe(a);
    expect(out2[1]).toBe(x);
    expect(out2[2]).not.toBe(b);
    expect(out2[0].ss).toBeUndefined();

    const list3 = [row(0, "X"), row(1, "A"), row(2, "B", true), row(3, "C", true)];
    expect(moveProgramItem(list3, 1, -1)).toEqual([row(1, "A"), row(0, "X"), row(2, "B"), row(3, "C", true)]);

    const tailDown = [row(0, "A"), row(1, "B", true), row(2, "X")];
    expect(moveProgramItem(tailDown, 1, 1)).toEqual([row(0, "A"), row(2, "X"), row(1, "B")]);

    const overGroupUp = [row(0, "G1"), row(1, "G2", true), row(2, "A"), row(3, "B", true)];
    expect(moveProgramItem(overGroupUp, 2, -1)).toEqual([row(2, "A"), row(0, "G1"), row(1, "G2", true), row(3, "B")]);

    const overGroupDown = [row(0, "A"), row(1, "B", true), row(2, "C"), row(3, "D", true)];
    expect(moveProgramItem(overGroupDown, 1, 1)).toEqual([row(0, "A"), row(2, "C"), row(3, "D", true), row(1, "B")]);
  });

  it("moves a solo item past an entire neighboring group without splitting it", () => {
    const a = row(0, "A");
    const b = row(1, "B", true);
    const y = row(2, "Y");
    const up = moveProgramItem([a, b, y], 2, -1);
    expect(up).toEqual([row(2, "Y"), row(0, "A"), row(1, "B", true)]);
    expect(up[0]).toBe(y);
    expect(up[1]).toBe(a);
    expect(up[2]).toBe(b);

    const down = moveProgramItem([y, a, b], 0, 1);
    expect(down).toEqual([row(0, "A"), row(1, "B", true), row(2, "Y")]);
    expect(down[0]).toBe(a);
    expect(down[1]).toBe(b);
    expect(down[2]).toBe(y);

    expect(moveProgramItem([row(0, "X"), row(1, "Y")], 1, -1)).toEqual([row(1, "Y"), row(0, "X")]);
  });

  it("returns an unchanged copy at list boundaries without mutating input", () => {
    const list = [row(0, "A"), row(1, "B", true)];
    const snap = clone(list);

    const top = moveProgramItem(list, 0, -1);
    expect(top).toEqual(snap);
    expect(top).not.toBe(list);

    const bottom = moveProgramItem(list, 1, 1);
    expect(bottom).toEqual(snap);
    expect(bottom).not.toBe(list);

    expect(moveProgramItem(list, -1, 1)).toEqual(snap);
    expect(moveProgramItem(list, 5, -1)).toEqual(snap);
    expect(list).toEqual(snap);
  });

  it("removeProgramItem promotes the next member when removing a group head", () => {
    const x = row(0, "X");
    const a = row(1, "A");
    const b = row(2, "B", true);
    const c = row(3, "C", true);
    const list = [x, a, b, c];
    const snap = clone(list);

    const res = removeProgramItem(list, 1);
    expect(res).toEqual([row(0, "X"), row(2, "B"), row(3, "C", true)]);
    expect(res[0]).toBe(x);
    expect(res[1]).not.toBe(b);
    expect(res[2]).toBe(c);
    expect(list).toEqual(snap);

    expect(removeProgramItem([row(0, "X"), row(1, "A"), row(2, "B", true)], 1)).toEqual([row(0, "X"), row(2, "B")]);

    const firstRemoved = removeProgramItem([row(0, "A"), row(1, "B", true), row(2, "C", true)], 0);
    expect(firstRemoved).toEqual([row(1, "B"), row(2, "C", true)]);
    expect(firstRemoved[0].ss).toBeUndefined();
  });

  it("removeProgramItem keeps the group intact for middle/tail removals and handles invalid indices", () => {
    const a = row(0, "A");
    const b = row(1, "B", true);
    const c = row(2, "C", true);
    const list = [a, b, c];
    const snap = clone(list);

    const mid = removeProgramItem(list, 1);
    expect(mid).toEqual([row(0, "A"), row(2, "C", true)]);
    expect(mid[0]).toBe(a);
    expect(mid[1]).toBe(c);

    const tail = removeProgramItem(list, 2);
    expect(tail).toEqual([row(0, "A"), row(1, "B", true)]);
    expect(tail[0]).toBe(a);
    expect(tail[1]).toBe(b);

    const neg = removeProgramItem(list, -1);
    expect(neg).toEqual(snap);
    expect(neg).not.toBe(list);

    const oob = removeProgramItem(list, 9);
    expect(oob).toEqual(snap);
    expect(oob).not.toBe(list);
    expect(list).toEqual(snap);
  });
});

describe("startLiveSession beginner volume", () => {
  const start = (decision?: "accept" | "reject", setup: (s: State) => void = () => {}) => {
    const state = DEFAULTS();
    state.programs.push({ id: "p", name: "P", selectedDate: "2026-05-11", items: [{ ex: "Back Squat", sets: 5, reps: "5" }] });
    if (decision) state.prefs.beginnerVolume = { [JSON.stringify(["p", "2026-05-11"])]: decision };
    setup(state);
    const live = startLiveSession(state, "p", MON);
    expect(state.programs[0].items[0].sets).toBe(5);
    return live.items[0].sets;
  };
  const past = (state: State, ex: string, daysAgo: number, t?: string) =>
    state.entries.push({
      id: ex + daysAgo,
      date: ymd(new Date(MON - daysAgo * 864e5)),
      ex,
      sets: [{ w: 1, r: 1, ...(t ? { t } : {}) }],
    });

  it("applies the reduction only when the user accepted it", () => {
    expect(start()).toBe(5);
    expect(start("reject")).toBe(5);
    expect(start("accept")).toBe(3);
  });

  it("judges experience from lifting days only", () => {
    expect(start("accept", s => past(s, "Deadlift", 100))).toBe(5);
    expect(start("accept", s => {
      past(s, "Treadmill Run", 100);
      past(s, "Deadlift", 100, "w");
    })).toBe(3);
  });
});
