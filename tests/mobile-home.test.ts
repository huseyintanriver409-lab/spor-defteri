import { describe, expect, it } from "vitest";
import { DEFAULTS } from "@spor-defteri/core/schema";
import { computeStreak, computeWeekStreak } from "@spor-defteri/core/streak";
import { LIB, YOGA } from "@spor-defteri/core/library";
import { homeSummary, latestSet, logDate, logExercise, streakNow } from "../apps/mobile/src/store/homeSummary.ts";

const now = new Date(2026, 11, 24, 12);
const today = "2026-12-24";
const bench = "Bench Press (Barbell)";
const entry = (date: string, ex = bench) => ({ date, ex, sets: [{ w: 50, r: 8 }] });

describe("Ana ve Takvim", () => {
  it("plansız ve zorunlu haftalık modda hedef günlerini tekilleştirir", () => {
    const s = DEFAULTS();
    s.goal = 2;
    const dates = ["2026-12-07", "2026-12-08", "2026-12-21", today];
    s.entries = [...dates.map(d => entry(d)), entry(today)];
    const expected = computeWeekStreak(dates, s.goal, now);
    expect(streakNow(s, now)).toMatchObject({ ...expected, kind: "week", count: 2, freezesLeft: 0 });
    s.plan.days = { MO: { prog: "A" } };
    s.streakMode = "week";
    expect(streakNow(s, now)).toMatchObject(expected);
    s.streakMode = "off";
    expect(streakNow(s, now)).toBeNull();
  });

  it("günlük seri, dondurma ve rozetler web ile aynı", () => {
    const s = DEFAULTS();
    s.plan.days = { MO: { prog: "A" }, TH: { prog: "A" } };
    const dates = ["2026-12-14", "2026-12-17", today];
    s.entries = dates.map(d => entry(d));
    expect(streakNow(s, now)).toMatchObject({
      ...computeStreak(dates, ["MO", "TH"], s.goal, now),
      kind: "day", count: 11, earned: [7], freezesLeft: 1,
    });
  });

  it("ana ekran yoga gününü sayar, lift serisi ve ısınma seti saymaz", () => {
    const s = DEFAULTS();
    s.prefs.focus = "lift";
    s.entries = [entry(today, LIB[YOGA][0]), { ...entry(today), sets: [{ t: "w", w: 20, r: 5 }] }];
    expect(homeSummary(s, now)).toMatchObject({ trained: true, days: 1, sets: 0, streak: { thisWeek: 0 } });
    s.prefs.focus = "yoga";
    expect(homeSummary(s, now)).toMatchObject({ data: null, streak: { thisWeek: 1 } });
  });

  it("boş günde en hazır program, taşınan günde plan önceliklidir", () => {
    const s = DEFAULTS();
    s.programs = [bench, "Squat (Barbell)"].map(ex => ({ id: ex, name: ex, items: [{ ex, sets: 3 }] }));
    s.entries = [{ ...entry(today), ts: now.getTime() - 3600000 }];
    expect(homeSummary(s, now).program?.id).toBe("Squat (Barbell)");
    s.plan.days = { WE: { prog: bench } };
    s.plan.moves = { "2026-12-23": { to: today, at: 42 } };
    expect(homeSummary(s, now)).toMatchObject({ program: { id: bench }, readiness: undefined });
  });
});

describe("Elle kayıt", () => {
  it("tarih gerçek bir yerel gün olmalı ve gelecekte olmamalı", () => {
    for (const value of ["2026-02-29", "2026-12-25", "2026-2-01", [], undefined]) {
      expect(logDate(value, today)).toBe(today);
    }
    expect(logDate("2024-02-29", today)).toBe("2024-02-29");
  });

  it("parametre yoksa son kaydı, geçersizse boş seçimi kullanır", () => {
    const s = DEFAULTS();
    expect(logExercise(s, undefined)).toBe("");
    s.custom = [{ name: "Özel", group: "Diğer" }];
    s.entries = [{ ...entry(today), ts: 1, u: 4, sets: [{ w: 20 }, { w: 30 }] },
      { ...entry(today, "Özel"), ts: 3 }];
    expect(logExercise(s, undefined)).toBe(bench);
    expect(logExercise(s, "Özel")).toBe("Özel");
    expect(logExercise(s, "geçersiz")).toBe("");
    expect(latestSet(s, bench)?.set.w).toBe(30);
    expect(latestSet(s, "Özel")?.set.r).toBe(8);
  });
});
