// @ts-ignore Node runtime is available to Vitest without @types/node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULTS, takeSnapshot, type State } from "@spor-defteri/core/schema";
import { saveAppState } from "@spor-defteri/core/storage";
import { nextPlan, trainedDays, upcomingPlan, type PlanAction } from "../apps/mobile/src/store/planActions.ts";

const now = new Date(2026, 11, 23, 12).getTime(); // Çarşamba
const today = "2026-12-23";
const day = (prog: string, time = "19:00") => ({ prog, time });
const extra = { moves: { "2026-12-21": { to: "2026-12-22", at: 42 } }, future: { x: true } };

function fixture() {
  const state = DEFAULTS();
  state.programs = ["A", "B", "C"].map(id => ({ id, name: id }));
  state.plan = { ...state.plan, ...extra };
  return state;
}

function apply(state: State, action: PlanAction) {
  const before = structuredClone(state);
  const plan = nextPlan(state, action, now);
  expect(state).toEqual(before);
  expect(plan).not.toBe(state.plan);
  expect(plan).toMatchObject(extra);
  state.plan = plan;
  return plan;
}

describe("programs.js renderPlan ile aynı plan JSON'u", () => {
  it("sabit gün açma, saat, program değiştirme ve dinlenme", () => {
    const state = fixture();
    const base = state.plan;
    expect(apply(state, { type: "day", code: "WE", prog: "B" })).toEqual({ ...base, days: { WE: day("B") } });
    apply(state, { type: "time", code: "WE", time: "06:07" });
    expect(apply(state, { type: "day", code: "WE", prog: "A" })).toEqual({ ...base, days: { WE: day("A", "06:07") } });
    expect(apply(state, { type: "time", code: "WE", time: "" }).days).toEqual({ WE: day("A") });
    expect(apply(state, { type: "day", code: "WE", prog: "" })).toEqual(base);
  });

  it("günün bilinmeyen alanlarını saat ve program değişiminde korur", () => {
    const state = fixture();
    state.plan.days = { WE: { ...day("A"), futureDay: 42 } };
    apply(state, { type: "time", code: "WE", time: "00:00" });
    expect(apply(state, { type: "day", code: "WE", prog: "B" }).days.WE)
      .toEqual({ ...day("B", "00:00"), futureDay: 42 });
  });

  it("sıradaki programı korur, kaydırır ve o haftayı sabitler", () => {
    const state = fixture();
    const base = { ...state.plan, mode: "rot", anchor: "2026-12-21" };
    const week = (mo: string, we: string, fr: string, tu?: string) => ({
      MO: day(mo), WE: day(we, "07:15"), FR: day(fr), ...(tu ? { TU: day(tu) } : {}),
    });
    state.plan.days = week("A", "B", "A");
    const ab = ["A", "B"];
    expect(apply(state, { type: "mode", mode: "rot" })).toEqual({
      ...base, rot: ab, shift: 0, days: week("A", "B", "A"),
    });
    expect(apply(state, { type: "toggle", code: "TU" })).toEqual({
      ...base, rot: ab, shift: 1, days: week("B", "B", "A", "A"),
    });
    expect(apply(state, { type: "add" })).toEqual({
      ...base, rot: ["A", "B", "C"], shift: 2, days: week("C", "B", "C", "A"),
    });
    expect(apply(state, { type: "replace", index: 1, prog: "C" })).toEqual({
      ...base, rot: ["A", "C", "C"], shift: 1, days: week("C", "A", "C", "C"),
    });
    const ac = ["A", "C"];
    expect(apply(state, { type: "remove", index: 2 })).toEqual({
      ...base, rot: ac, shift: 0, days: week("A", "A", "C", "C"),
    });
    expect(apply(state, { type: "toggle", code: "TU" })).toEqual({
      ...base, rot: ac, shift: 1, days: week("C", "A", "C"),
    });
    expect(apply(state, { type: "shift" })).toEqual({
      ...base, rot: ac, shift: 2, days: week("A", "C", "A"),
    });
    // Sonraki hafta üç gün nedeniyle sıra tersine döner.
    expect(nextPlan(state, { type: "mode", mode: "fixed" }, new Date(2026, 11, 30).getTime()))
      .toEqual({ ...base, mode: "fixed", rot: ac, shift: 2, days: week("C", "A", "C") });
  });

  it("boş haftada ilk iki program, tümü kullanıldıysa yeniden ilk program", () => {
    const state = fixture();
    expect(apply(state, { type: "mode", mode: "rot" }).rot).toEqual(["A", "B"]);
    apply(state, { type: "add" });
    expect(apply(state, { type: "add" }).rot).toEqual(["A", "B", "C", "A"]);
    state.plan.rot = ["A"];
    expect(apply(state, { type: "remove", index: 0 }).rot).toEqual(["A"]);
  });

  it("geçmiş bitiş tarihini reddeder, bugünü kabul eder", () => {
    const state = fixture();
    state.plan.until = "2027-01-01";
    expect(apply(state, { type: "until", date: "2026-12-22" }).until).toBe("2027-01-01");
    expect(apply(state, { type: "until", date: today }).until).toBe(today);
  });

  it("süre, hatırlatma ve bitiş tarihini web sınırlarıyla kaydeder", () => {
    const state = fixture();
    const base = state.plan;
    apply(state, { type: "dur", value: "75.9" });
    apply(state, { type: "remind", value: "15" });
    expect(apply(state, { type: "until", date: "2027-01-01" }))
      .toEqual({ ...base, dur: 75, remind: 15, until: "2027-01-01" });
    expect(apply(state, { type: "dur", value: "4" }).dur).toBe(10);
    expect(apply(state, { type: "remind", value: "-2" }).remind).toBe(0);
    apply(state, { type: "dur", value: "" });
    apply(state, { type: "remind", value: "" });
    expect(apply(state, { type: "until", date: "" })).toEqual({ ...base, remind: 0 });
  });

  it("settingsU yalnız mevcut kayıt yolunda değişir", async () => {
    const state = fixture();
    const snapshot = takeSnapshot(state);
    apply(state, { type: "day", code: "MO", prog: "A" });
    expect(state.settingsU).toBe(0);
    let json = "";
    const store = { get: () => json, set: (_: string, value: string) => { json = value; }, remove: () => {} };
    const next = await saveAppState(store, state, snapshot, { now });
    expect(JSON.parse(json)).toMatchObject({ settingsU: now, plan: state.plan });
    await saveAppState(store, state, next, { now: now + 1 });
    expect(state.settingsU).toBe(now);
  });
});

describe("sıradaki 14 gün", () => {
  const move = { type: "move", origin: today, date: today, to: "2026-12-24" } as const;
  function scheduled() {
    const state = fixture();
    state.plan.days = { WE: day("A"), TH: day("B"), TU: day("C") };
    return state;
  }

  it("bugün ve 13. gün dahil, 14. gün hariç; geri alma damgası korunur", () => {
    const state = scheduled();
    expect(upcomingPlan(state, today).map(r => r.date)).toEqual([
      today, "2026-12-24", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-05",
    ]);
    expect(apply(state, move).moves).toEqual({ ...extra.moves, [today]: { to: move.to, at: now } });
    expect(upcomingPlan(state, today).slice(0, 2).map(r => r.origin)).toEqual([move.to, today]);
    expect(nextPlan(state, { ...move, date: move.to, to: today }, now + 1).moves)
      .toEqual({ ...extra.moves, [today]: { to: today, at: now + 1 } });
  });

  it("geçmişe, eski satırdan veya tamamlanmış günden taşımaz", () => {
    const state = scheduled();
    expect(nextPlan(state, { ...move, to: "2026-12-22" }, now)).toEqual(state.plan);
    expect(nextPlan(state, { ...move, date: "2026-12-25" }, now)).toEqual(state.plan);
    state.sessions = [{ date: today, end: null }];
    state.entries = [{ date: today, sets: [] }];
    expect(upcomingPlan(state, today)[0].done).toBe(false);
    state.entries[0].sets = [{}];
    expect(upcomingPlan(state, today)[0].done).toBe(true);
    expect(nextPlan(state, move, now)).toEqual(state.plan);
    state.entries = [];
    state.sessions[0].end = now;
    expect(nextPlan(state, move, now)).toEqual(state.plan);
  });

  it("geçmişten gelen satır görünür ama geçmişe geri alınamaz", () => {
    const state = scheduled();
    const origin = "2026-12-22";
    state.plan.moves = { [origin]: { to: today, at: now - 1 } };
    expect(upcomingPlan(state, today)[1]).toMatchObject({ origin, date: today, done: false });
    expect(nextPlan(state, { type: "move", origin, date: today, to: origin }, now)).toEqual(state.plan);
    expect(nextPlan(state, { type: "move", origin, date: today, to: move.to }, now).moves)
      .toEqual({ [origin]: { to: move.to, at: now } });
  });

  it("çakışmada önce program eşleşir, seans ve setler iki kez sayılmaz", () => {
    const state = scheduled();
    apply(state, move);
    state.entries = [{ date: move.to, sets: [{}] }];
    const done = () => upcomingPlan(state, today).slice(0, 2).map(r => r.done);
    expect(done()).toEqual([true, false]);
    state.sessions = [{ date: move.to, prog: "A", end: now }];
    expect(done()).toEqual([false, true]);
    expect(nextPlan(state, { ...move, date: move.to, to: today }, now)).toEqual(state.plan);
    state.sessions.unshift({ date: move.to, end: now });
    expect(done()).toEqual([true, true]);
  });

  it("14 günün ötesine taşınan listede kalır ve geri alınır; iptal ve geçersizler görünmez", () => {
    const state = scheduled();
    const far = "2028-03-07"; // Salı: o günün kendi antrenmanı listeye girmez
    apply(state, { ...move, to: far });
    const rows = upcomingPlan(state, today);
    expect(rows.filter(r => r.date > "2027-01-05")).toEqual([
      expect.objectContaining({ origin: today, date: far, done: false }),
    ]);
    expect(rows.at(-1)!.origin).toBe(today);
    expect(upcomingPlan({ ...state, programs: state.programs.slice(1) }, today).some(r => r.date === far)).toBe(false);
    apply(state, { type: "move", origin: today, date: far, to: today });
    expect(upcomingPlan(state, today)[0]).toMatchObject({ origin: today, date: today });
    expect(upcomingPlan(state, today).some(r => r.date === far)).toBe(false);
  });

  it("asıl günü geçmişte, 14 günün ötesine taşınmış antrenman başka güne taşınır", () => {
    const state = scheduled();
    const origin = "2026-12-17", far = "2027-02-10";
    state.plan.moves = { ...extra.moves, [origin]: { to: far, at: 1 } };
    const action = { type: "move", origin, date: far } as const;
    expect(upcomingPlan(state, today).at(-1)).toMatchObject({ origin, date: far });
    expect(nextPlan(state, { ...action, to: origin }, now)).toEqual(state.plan);
    expect(apply(state, { ...action, to: "2026-12-26" }).moves![origin]).toEqual({ to: "2026-12-26", at: now });
  });

  it("bitmiş seans ya da setli kayıt olan gün hedef olamaz (geri alma dahil)", () => {
    const state = scheduled();
    const to = "2026-12-26";
    state.sessions = [{ date: to, end: null }];
    state.entries = [{ date: to, sets: [] }];
    expect(trainedDays(state).has(to)).toBe(false);
    expect(nextPlan(state, { ...move, to }, now).moves).toHaveProperty(today);
    for (const done of [{ sessions: [{ date: to, end: now }], entries: [] },
      { sessions: [], entries: [{ date: to, sets: [{}] }] }]) {
      Object.assign(state, done);
      expect(trainedDays(state).has(to)).toBe(true);
      expect(nextPlan(state, { ...move, to }, now)).toEqual(state.plan);
    }
    apply(state, { ...move, to: "2026-12-27" });
    state.entries = [{ date: today, sets: [{}] }];
    expect(nextPlan(state, { ...move, date: "2026-12-27", to: today }, now + 1)).toEqual(state.plan);
  });
});

const src = (rel: string) => readFileSync(new URL("../apps/mobile/" + rel, import.meta.url), "utf8");

it("seçicide yapılmış gün ve geri alma düğmesi pasif", () => {
  expect(src("src/components/programs/WeeklyPlan.tsx")).toContain("blocked={trained}");
  const editor = src("src/components/programs/PlanEditors.tsx");
  expect(editor).toContain("onPress={d === date || blocked?.has(d) ? undefined : () => save(d)}");
  expect(editor).toContain("disabled={blocked?.has(origin)}");
});

it("boş Programlar görünümü iki doğrudan düğme verir", () => {
  const screen = src("app/(tabs)/programs.tsx");
  expect(screen).toContain('router.push("/program-library")');
  expect(screen).toContain('label={t("programs.add_own")} onPress={() => router.push("/program-edit")}');
});
