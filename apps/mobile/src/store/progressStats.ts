import { bodyModel } from "@spor-defteri/core/body-model";
import type { Program } from "@spor-defteri/core/calendar";
import { mondayOf, parse, ymd } from "@spor-defteri/core/dates";
import { lang, t } from "@spor-defteri/core/i18n";
import { YOGA } from "@spor-defteri/core/library";
import {
  MUSCLES, fatigueTier, rankForMuscle, sessionBreakdown, sessionTier, setsByMuscle,
} from "@spor-defteri/core/musclemap";
import { isRot, type Plan } from "@spor-defteri/core/plan";
import { programItems } from "@spor-defteri/core/program-data";
import { recoveryMap as coreRecovery, sorenessPossible, type RecoveryInput, type MuscleRecovery } from "@spor-defteri/core/recovery";
import type { State } from "@spor-defteri/core/schema";
import { e1rm, liftScore, volume, work, type WorkSet } from "@spor-defteri/core/training";
import { groupWeek, planWeek, programGroup } from "@spor-defteri/core/weekly-load";
import { activityDates, practiceSeconds, programVisible, yogaWeekGoal } from "@spor-defteri/core/yoga";
import { nameComparer } from "./exerciseSearch";
import type { ExerciseMeta } from "./exerciseMuscles";

type Entry = RecoveryInput["entries"][number] & { ts?: number };
type Load = Record<string, number>;
type RecoveryMap = Record<string, MuscleRecovery>;
type Point = { date: string; v: number };
export type Metric = "w" | "e" | "v" | "max" | "sum";

// State stores open-ended Stamped records. Narrow them at the store boundary.
const entries = (state: State) => state.entries as Entry[];
const programs = (state: State) => state.programs as Program[];
const byDate = (a: Entry, b: Entry) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0;

function offset(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return ymd(d);
}

export function weekSummary(state: State, meta: ExerciseMeta, monday = mondayOf(new Date())) {
  const start = ymd(monday), end = offset(monday, 6);
  const inWeek = (date: string) => date >= start && date <= end;
  const all = entries(state);
  const list = all.filter(e => inWeek(e.date));
  const lifts = list.filter(e => meta.isSport(e.ex));
  const days = activityDates(all, meta.focus(), meta.groupOf).filter(inWeek).length;
  const sets = lifts.reduce((n, e) => n + work(e.sets).length, 0);
  const timeMs = state.sessions.filter(s => inWeek(s.date)).reduce((n, s) => n + s.end - s.start, 0);
  const totals = { days, sets, timeMs, volume: lifts.reduce((n, e) => n + volume(e.sets), 0) };
  if (!meta.yogaOn()) return { ...totals, yoga: null };

  const previousStart = offset(monday, -7);
  const poses = list.filter(e => meta.isYoga(e.ex));
  const previous = all.filter(e => e.date >= previousStart && e.date < start && meta.isYoga(e.ex));
  if (meta.liftOn() && !poses.length && !previous.length) return { ...totals, yoga: null };
  const mins = (es: Entry[]) => Math.round(es.reduce((n, e) => n + practiceSeconds(e.sets), 0) / 60);
  const minutes = mins(poses);
  return { ...totals, yoga: {
    goal: yogaWeekGoal(all, meta.groupOf, start), minutes, poses: new Set(poses.map(e => e.ex)).size,
    diff: minutes - mins(previous), hasPrevious: !!previous.length, hasEntries: !!poses.length,
  } };
}

function loadSince(state: State, meta: ExerciseMeta, start: string, end?: string) {
  return setsByMuscle(entries(state)
    .filter(e => e.date >= start && (!end || e.date <= end) && meta.isSport(e.ex))
    .map(e => ({ ex: e.ex, sets: work(e.sets).length })), meta.musclesOf);
}

export function weekLoad(state: State, meta: ExerciseMeta, monday = mondayOf(new Date())) {
  return loadSince(state, meta, ymd(monday), offset(monday, 6));
}

// bodymap.weekSets has no upper bound, unlike the selected week in renderWeek.
export function weekSets(state: State, meta: ExerciseMeta, now = new Date()) {
  return loadSince(state, meta, ymd(mondayOf(now)));
}

export function weeklyTiers(load: Load) {
  return Object.fromEntries(Object.entries(load).map(([m, sets]) => {
    const tier = sessionTier(sets);
    return [m, "g-" + (tier === "hasar" ? "maksimum" : tier)];
  }));
}

export function programWeek(state: State, id: string, meta: ExerciseMeta, now = new Date()) {
  const plan: Plan = state.plan, ps = programs(state);
  const ids = programGroup(ps, id);
  const planned = isRot(plan) ? plan.rot! : Object.values(plan.days).map(d => d.prog);
  return planned.some(key => ids.includes(key))
    ? planWeek(plan, ps, now, meta.musclesOf, ids)
    : groupWeek(ps, ids, meta.musclesOf);
}

export function recoveryMap(state: State, meta: ExerciseMeta, now: number) {
  return coreRecovery({
    entries: entries(state).filter(e => meta.isSport(e.ex)),
    sessions: state.sessions as RecoveryInput["sessions"], profile: state.profile,
    isCardio: meta.isCardio, musclesOf: meta.musclesOf, now,
  });
}

export function fatigueTiers(map: RecoveryMap) {
  return Object.fromEntries(MUSCLES.map(m => [m, fatigueTier(map[m])]));
}

export function sorenessMuscles(map: RecoveryMap, tiers: Record<string, string>) {
  return MUSCLES.filter(m => tiers[m] === "toparlaniyor" && sorenessPossible(map[m]));
}

export function fatigueSummary(map: RecoveryMap) {
  const recent = Object.values(map).filter(r => r.hrs < Math.max(96, r.need));
  const score = recent.length ? recent.reduce((n, r) => n + (1 - r.pct), 0) / recent.length : 0;
  const lvl = score <= 0 ? 0 : Math.min(5, 1 + Math.floor(score * 5));
  return { lvl, label: t("bodymap.fl_" + lvl) };
}

export function recovery(state: State, meta: ExerciseMeta, now = Date.now()) {
  const map = recoveryMap(state, meta, now);
  const ranked = programs(state).filter(p => programVisible(meta.focus(), p.items, meta.groupOf))
    .map(p => {
      const ms = [...new Set(p.items.flatMap(i => meta.musclesOf(i.ex).p))];
      const s = ms.length ? ms.reduce((n, m) => n + (map[m]?.pct ?? 1), 0) / ms.length : 0;
      return { p, s };
    }).filter(row => row.s > 0).sort((a, b) => b.s - a.s);
  const tiers = fatigueTiers(map);
  const model: "m" | "f" = bodyModel(state.prefs, state.profile.sex);
  return { map, tiers, sorenessMuscles: sorenessMuscles(map, tiers), summary: fatigueSummary(map), ranked,
    model };
}

export function muscleDetail(state: State, muscle: string, meta: ExerciseMeta, now = Date.now(),
  map = recoveryMap(state, meta, now)) {
  const r: MuscleRecovery | undefined = map[muscle];
  const tier = fatigueTier(r);
  const ago = !r ? "" : r.hrs < 1 ? t("bodymap.just_now")
    : r.hrs < 24 ? t("bodymap.hours_ago", { n: Math.round(r.hrs) })
    : t("bodymap.days_ago", { n: Math.floor(r.hrs / 24) });
  const daysLeft = r && (tier === "yorgun" || tier === "asiri") ? Math.max(1, Math.ceil((r.need - r.hrs) / 24)) : null;
  const counts: Record<string, number> = Object.create(null);
  for (const { ex } of entries(state)) counts[ex] = (counts[ex] || 0) + 1;
  const names = meta.discoverableEx().filter(e => e.group !== YOGA).map(e => e.name);
  const list = rankForMuscle(muscle, names, meta.musclesOf, counts);
  const progs = programs(state).map(p => {
    const rows = sessionBreakdown(programItems(p).filter(i => i.ex), meta.musclesOf);
    return { p, sets: rows.find(row => row.muscle === muscle)?.sets ?? 0 };
  }).filter(row => row.sets > 0).sort((a, b) => b.sets - a.sets);
  return { r, tier, ago, daysLeft, programs: progs, list };
}

const estimatedMax = (sets: WorkSet[]) => sets.reduce((best, s) =>
  Number(s.r) <= 12 ? Math.max(best, e1rm(+s.w! || 0, +s.r! || 0)) : best, 0);
const seconds = (sets: WorkSet[]) => sets.reduce((sum, s) => sum + (+s.sec! || 0), 0);

export function sessionValue(e: Pick<Entry, "ex" | "sets">, metric: Metric, meta: ExerciseMeta) {
  if (meta.isCardio(e.ex)) return e.sets.reduce((n, s) => n + (+s.w! || 0), 0);
  if (meta.isYoga(e.ex)) return practiceSeconds(e.sets);
  const ws = work(e.sets);
  if (meta.isTimed(e.ex)) return metric === "sum" ? seconds(ws) : ws.reduce((v, s) => Math.max(v, +s.sec! || 0), 0);
  if (metric === "e") return estimatedMax(ws);
  if (metric === "v") return volume(e.sets);
  return ws.reduce((v, s) => Math.max(v, +s.w! || 0), 0);
}

function forecastFor(list: Entry[]) {
  const ep = list.map(e => ({ t: parse(e.date).getTime() / 864e5, v: estimatedMax(work(e.sets)) }))
    .filter(p => p.v > 0).slice(-8);
  const n = ep.length;
  if (n < 3 || ep[n - 1].t - ep[0].t < 7) return null;
  const mx = ep.reduce((a, p) => a + p.t, 0) / n, my = ep.reduce((a, p) => a + p.v, 0) / n;
  const slope = ep.reduce((a, p) => a + (p.t - mx) * (p.v - my), 0)
    / ep.reduce((a, p) => a + (p.t - mx) ** 2, 0);
  const last = ep[n - 1].t, pred = my + slope * (last + 28 - mx);
  return { n, slope, pred, plateau: slope <= 0.005, date: offset(new Date(last * 864e5), 28) };
}

export function recordedNames(state: State, meta: ExerciseMeta) {
  return [...new Set(entries(state).map(e => e.ex))]
    .filter(name => meta.groupShown(meta.groupOf(name))).sort(nameComparer(lang()));
}

export function history(state: State, ex: string, metric: Metric, meta: ExerciseMeta,
  names = recordedNames(state, meta)) {
  const cardio = meta.isCardio(ex), timed = meta.isTimed(ex), yoga = meta.isYoga(ex);
  const list = entries(state).filter(e => e.ex === ex).sort(byDate);
  const points = list.map(e => ({ date: e.date, v: sessionValue(e, metric, meta) })).filter(p => p.v > 0);
  const forecast = !cardio && !timed && ex ? forecastFor(list) : null;
  const proj = forecast && !forecast.plateau && metric === "e" ? { date: forecast.date, v: forecast.pred } : null;
  const sets = list.flatMap(e => work(e.sets));
  const max = !sets.length || (cardio && !timed) ? null : sets.reduce((n, s) =>
    Math.max(n, Number(timed ? s.sec : s.w) || 0), -Infinity);
  const oneRM = !sets.length || (cardio && !timed) ? null
    : timed ? (yoga ? practiceSeconds(sets) : seconds(sets)) : estimatedMax(sets);
  return { names, points, forecast, proj, max, oneRM, count: list.length, cardio, timed, yoga };
}

export function chartGeometry(points: readonly Point[], proj: Point | null, W: number, H: number) {
  if (points.length < 2) return null;
  const L = 38, R = 12, T = 12, B = 22;
  const ts = points.map(p => parse(p.date).getTime());
  const t0 = ts[0], t1 = proj ? parse(proj.date).getTime() : ts[ts.length - 1];
  let lo = proj?.v ?? Infinity, hi = proj?.v ?? -Infinity;
  for (const { v } of points) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (lo === hi) { lo--; hi++; }
  const pad = (hi - lo) * 0.08;
  lo -= pad;
  hi += pad;
  const x = (ms: number) => L + (t1 === t0 ? 0 : (ms - t0) * (W - L - R) / (t1 - t0));
  const y = (v: number) => T + (hi - v) * (H - T - B) / (hi - lo);
  return {
    lo, hi, left: L, right: W - R,
    ticks: [hi, (lo + hi) / 2, lo].map(v => ({ v, y: y(v) })),
    points: points.map((p, i) => ({ x: x(ts[i]), y: y(p.v) })),
    proj: proj ? { x: x(t1), y: y(proj.v) } : null,
  };
}

export const REP_COLS = [1, 3, 5, 8, 10, 12] as const;

export function records(state: State, meta: ExerciseMeta) {
  const lifts = entries(state).filter(e => meta.isSport(e.ex));
  const by = new Map<string, { ex: string; reps: Record<number, number>; e1: number }>();
  const events: { date: string; ex: string; w: number; prev: number }[] = [];
  const best = new Map<string, number>();
  lifts.sort((a, b) => byDate(a, b) || Number(a.ts) - Number(b.ts));
  for (const { ex, date, sets } of lifts) {
    let top = 0;
    for (const s of work(sets)) {
      let row = by.get(ex);
      if (!row) {
        row = { ex, reps: {}, e1: 0 };
        by.set(ex, row);
      }
      const w = +s.w! || 0, r = +s.r! || 0;
      top = Math.max(top, w);
      if (!w || !r) continue;
      for (const n of REP_COLS) if (r >= n && w > (row.reps[n] || 0)) row.reps[n] = w;
      if (r <= 12) row.e1 = Math.max(row.e1, e1rm(w, r));
    }
    const prev = best.get(ex) || 0;
    if (top > prev) {
      if (prev) events.push({ date, ex, w: top, prev });
      best.set(ex, top);
    }
  }
  const compare = nameComparer(lang());
  const rows = [...by.values()].sort((a, b) => compare(meta.groupOf(a.ex), meta.groupOf(b.ex)) || compare(a.ex, b.ex));
  return { rows, events: events.slice(-10).reverse() };
}

export const LIFTS: { key: keyof typeof STD.m; label: string; names: string[]; bw?: boolean }[] = [
  { key:"squat", label:"Squat", names:["Back Squat","High-Bar Squat","Low-Bar Squat"] },
  { key:"bench", label:"Bench Press", names:["Bench Press (Barbell)"] },
  { key:"dead", label:"Deadlift", names:["Deadlift","Sumo Deadlift"] },
  { key:"ohp", label:"Overhead Press", names:["Overhead Press (Barbell)"] },
  { key:"row", label:"Barbell Row", names:["Barbell Row","Pendlay Row"] },
  { key:"pull", get label() { return t("stats.lift_pull"); }, names:["Pull-up","Weighted Pull-up","Chin-up"], bw:true },
];
// 1RM / vücut ağırlığı eşikleri: Başlangıç, Acemi, Orta, İleri, Elit (yaklaşık)
export const STD = {
  m: { squat:[0.75,1.25,1.5,2.25,2.75], bench:[0.5,0.75,1.25,1.75,2.0], dead:[1.0,1.5,2.0,2.5,3.0], ohp:[0.35,0.55,0.8,1.05,1.35], row:[0.5,0.75,1.0,1.5,1.75], pull:[1.0,1.1,1.3,1.6,1.85] },
  f: { squat:[0.5,0.75,1.25,1.5,2.0], bench:[0.25,0.5,0.75,1.0,1.5], dead:[0.5,1.0,1.25,1.75,2.5], ohp:[0.2,0.35,0.5,0.75,1.0], row:[0.25,0.4,0.65,0.9,1.2], pull:[0.85,1.0,1.15,1.35,1.6] }
};

export function bodyweight(state: State): number {
  let latest: { date: string; weight: number } | undefined;
  for (const b of state.body) {
    if (b.weight && (!latest || b.date > latest.date)) latest = { date: b.date, weight: Number(b.weight) };
  }
  return latest?.weight || parseFloat(state.profile.bw) || 0;
}

export function power(state: State) {
  const bw = bodyweight(state), missingSex = !state.profile.sex;
  const std = STD[state.profile.sex === "f" ? "f" : "m"];
  const lifts = bw ? LIFTS.map(L => {
    let best = 0, date = "";
    for (const e of entries(state)) {
      if (!L.names.includes(e.ex)) continue;
      for (const s of work(e.sets)) {
        const reps = Number(s.r);
        if (reps < 1 || reps > 10) continue;
        const v = e1rm((+s.w! || 0) + (L.bw ? bw : 0), reps);
        if (v > best) { best = v; date = e.date; }
      }
    }
    if (!best) return { L };
    const ratio = best / bw, { s, lv } = liftScore(ratio, std[L.key]);
    return { L, best, date, ratio, s, lv, next: lv < 5 ? std[L.key][lv] * bw : null };
  }) : [];
  const done = lifts.filter(row => row.best).length;
  const avg = done ? lifts.reduce((n, row) => n + (row.s ?? 0), 0) / done : null;
  return { bw, missingSex, lifts, done, score: avg === null ? null : Math.round(avg),
    level: avg === null ? null : Math.min(5, Math.floor(avg / 20)) };
}
