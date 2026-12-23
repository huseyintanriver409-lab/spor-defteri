import { expect, it } from "vitest";
import { movePlanDay, planOccurrences, progIdOn, pruneMoves, targetOf, type Plan } from "@spor-defteri/core/plan";
import { HORIZON_DAYS, MAX_UNTIL_DAYS, plannedDates, plannedOn, planSignature } from "@spor-defteri/core/calendar";
import { ymd } from "@spor-defteri/core/dates";
import { planWeek } from "@spor-defteri/core/weekly-load";
import { DEFAULTS } from "@spor-defteri/core/schema";
import { programsWithMap } from "../apps/mobile/src/components/programs/mapAvailability";
import { createExerciseMeta } from "../apps/mobile/src/store/exerciseMuscles";

const programs = [
  { id: "a", name: "A", items: [{ ex: "x", sets: 2 }] },
  { id: "b", name: "B", items: [{ ex: "y", sets: 3 }] },
];
const mo = "2026-11-02", tu = "2026-11-03", th = "2026-11-05", next = "2026-11-09";
const today = new Date(2026, 10, 2, 12);
const fixed = (): Plan => ({ days: { MO: { prog: "a", time: "08:30" }, TH: { prog: "b" } }, dur: 60, remind: 10 });
const rot = (): Plan => ({ ...fixed(), mode: "rot", rot: ["a", "b"], anchor: mo, shift: 1 });
const sig = (p: Plan) => planSignature(p, programs, "UTC");

it("kaydırmasız sabit ve sırayla planların eski imzaları birebir korunur", () => {
  expect(sig(fixed())).toBe('d1:["tr","UTC",60,10,"",[["MO","08:30","A",[{"ex":"x","sets":2}]],["TU"],["WE"],["TH","19:00","B",[{"ex":"y","sets":3}]],["FR"],["SA"],["SU"]]]');
  expect(sig(rot())).toBe('d1:["tr","UTC",60,10,"",[["MO","08:30","A",[{"ex":"x","sets":2}]],["TU"],["WE"],["TH","19:00","B",[{"ex":"y","sets":3}]],["FR"],["SA"],["SU"]],["rot","2026-11-02",1,[["A",[{"ex":"x","sets":2}]],["B",[{"ex":"y","sets":3}]]]]]');
});

it("imza hedefle değişir, kayıt sırası ve damgayla değişmez", () => {
  const a = fixed(), b = fixed();
  movePlanDay(a, mo, tu, 1);
  expect(sig(a)).not.toBe(sig(b));
  movePlanDay(a, th, next, 2);
  movePlanDay(b, th, next, 3);
  movePlanDay(b, mo, tu, 4);
  expect(sig(a)).toBe(sig(b));
  movePlanDay(b, mo, th, 5);
  expect(sig(a)).not.toBe(sig(b));
});

it("geri alınınca damga kalır, gün ve imza eski haline döner", () => {
  const p = rot();
  movePlanDay(p, mo, tu, 1);
  expect(targetOf(p, mo)).toBe(tu);
  movePlanDay(p, mo, mo, 2);
  expect(p.moves?.[mo]).toEqual({ to: mo, at: 2 });
  expect(targetOf(p, mo)).toBe(mo);
  expect(sig(p)).toBe(sig(rot()));
  expect(plannedDates(p, programs, today)).toEqual(plannedDates(rot(), programs, today));
});

it("iki yönde hedefe göre süzer, sıra ve saat asıl günden gelir", () => {
  const p = rot();
  movePlanDay(p, mo, th, 1);
  movePlanDay(p, th, next, 2);
  movePlanDay(p, next, tu, 3);
  expect(planOccurrences(p, programs, tu, th)).toEqual([
    { origin: next, date: tu, code: "MO", time: "08:30", p: programs[1] },
    { origin: mo, date: th, code: "MO", time: "08:30", p: programs[1] },
  ]);
  expect(plannedOn(p, programs, mo)).toBeNull();
  expect(plannedOn(p, programs, next)).toBe(programs[0]);
  expect(progIdOn(p, th)).toBe("a");
  expect(progIdOn(p, tu)).toBeNull();
});

it("çakışmada önce günün kendisi, sonra taşınanlar asıl tarih sırasıyla gelir", () => {
  const p = fixed();
  movePlanDay(p, next, th, 1);
  movePlanDay(p, mo, th, 2);
  expect(planOccurrences(p, programs, th, th).map(x => x.origin)).toEqual([th, mo, next]);
  expect(plannedOn(p, programs, th)).toBe(programs[1]);
  expect(plannedDates(p, programs, today)[0]).toMatchObject({ date: th, time: "19:00", p: { name: "B + A + A" } });
});

it("bitiş asıl günü sınırlar, geçmişte biten planın taşınan günü görünür", () => {
  const p = { ...fixed(), until: mo };
  movePlanDay(p, mo, next, 1);
  movePlanDay(p, th, tu, 2);
  expect(plannedDates(p, programs, new Date(2026, 10, 3))).toEqual([
    { date: next, code: "MO", time: "08:30", p: programs[0] },
  ]);
  expect(plannedOn(p, programs, next)).toBe(programs[0]);
  expect(plannedOn(p, programs, tu)).toBeNull();
});

it.each([["", HORIZON_DAYS], [mo, MAX_UNTIL_DAYS]] as const)("hedef ufkun son günü dahil, sonrası hariç (bitiş %s)", (until, limit) => {
  const p = { ...fixed(), until };
  const last = ymd(new Date(2026, 10, 2 + limit)), beyond = ymd(new Date(2026, 10, 3 + limit));
  movePlanDay(p, "2026-10-29", last, 1);
  movePlanDay(p, mo, beyond, 2);
  const days = plannedDates(p, programs, today);
  expect(days.at(-1)?.date).toBe(last);
  expect(days.at(-1)?.p.name).toContain("B");
  expect(days.some(x => x.date === beyond)).toBe(false);
});

it("şablondan çıkan ya da programı silinen gün kaydırılmaz", () => {
  const p = fixed();
  movePlanDay(p, mo, tu, 1);
  expect(plannedOn(p, [programs[1]], tu)).toBeNull();
  delete p.days.MO;
  expect(plannedOn(p, programs, tu)).toBeNull();
  expect(sig(p)).toBe(sig({ ...p, moves: {} }));
});

it("bozuk kayıtları yok sayar, geçersiz tarih veya damga yazmaz", () => {
  const p = fixed();
  for (const bad of ["", "xyz", "2026-2-02", "2026-02-29", "2026-11-31", "2026-13-01"]) {
    movePlanDay(p, bad, mo, 1);
    movePlanDay(p, mo, bad, 1);
  }
  movePlanDay(p, mo, tu, NaN);
  expect(p.moves).toBeUndefined();
  for (const moves of [null, 1, "x", [], { [mo]: null }, { [mo]: "x" }, { [mo]: { to: tu, at: "1" } },
    { [mo]: { to: "2026-02-29", at: 1 } }, { invalid: { to: tu, at: 1 } }]) {
    Object.assign(p, { moves });
    expect(targetOf(p, mo)).toBe(mo);
    expect(sig(p)).toBe(sig(fixed()));
    expect(planOccurrences(p, programs, mo, tu).map(x => x.date)).toEqual([mo]);
    pruneMoves(p, next);
  }
  movePlanDay(p, "2028-02-29", tu, 1);
  expect(targetOf(p, "2028-02-29")).toBe(tu);
});

it("yalnız iki tarihi de 60 günden eski kaydırmaları budar", () => {
  const p = fixed();
  movePlanDay(p, "2026-09-01", "2026-09-02", 1);
  movePlanDay(p, "2026-09-02", "2026-09-03", 2);
  movePlanDay(p, "2026-09-03", "2026-09-01", 3);
  movePlanDay(p, mo, mo, 4);
  pruneMoves(p, mo);
  expect(Object.keys(p.moves!)).toEqual(["2026-09-02", "2026-09-03", mo]);
});

it("haftalık yük ve harita bitiş dahil yalnız şablona bakar", () => {
  const p = { ...fixed(), until: mo };
  const state = DEFAULTS();
  state.plan = p;
  state.programs = programs.map(x => ({ ...x, items: [{ ex: "Bench Press (Barbell)", sets: 2 }] }));
  const meta = createExerciseMeta(state);
  movePlanDay(p, mo, next, 1);
  movePlanDay(p, "2026-10-29", tu, 2);
  expect(planWeek(p, programs, today, () => ({ p: ["kas"], s: [] }))?.load).toEqual({ kas: 2 });
  expect(programsWithMap(state, meta, today)).toEqual(new Set(["a"]));
  expect(planWeek(p, programs, next, meta.musclesOf)).toBeNull();
  expect(programsWithMap(state, meta, new Date(2026, 10, 9))).toEqual(new Set());
});

it("plannedDates gün kodu hedef tarihin günüdür, saat asıl günden gelir", () => {
  const p = fixed();
  movePlanDay(p, mo, tu, 1);
  expect(plannedDates(p, programs, today)[0]).toMatchObject({ date: tu, code: "TU", time: "08:30" });
  expect(planOccurrences(p, programs, tu, tu)[0].code).toBe("MO");
});

it("biçimi bozuk bitiş: plannedDates yok sayar, plannedOn metin olarak sınırlar", () => {
  const year = plannedDates({ ...fixed(), until: ymd(new Date(2026, 10, 2 + MAX_UNTIL_DAYS)) }, programs, today);
  for (const until of ["1/1/2027", "yarın", "2027-1-1"]) {
    const p = { ...fixed(), until };
    expect(plannedDates(p, programs, today)).toEqual(year);
    movePlanDay(p, mo, tu, 1);
    expect(plannedDates(p, programs, today)[0].date).toBe(tu);
  }
  expect(plannedOn({ ...fixed(), until: "1/1/2027" }, programs, mo)).toBeNull();
  expect(plannedOn({ ...fixed(), until: "yarın" }, programs, mo)).toBe(programs[0]);
});
