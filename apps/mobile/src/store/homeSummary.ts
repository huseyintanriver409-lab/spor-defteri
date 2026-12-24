import type { Program } from "@spor-defteri/core/calendar";
import { mondayOf, parse, ymd } from "@spor-defteri/core/dates";
import { planOccurrences } from "@spor-defteri/core/plan";
import type { State } from "@spor-defteri/core/schema";
import {
  BADGES, FREEZES_PER_MONTH, WEEK_BADGES, WEEK_FREEZES_PER_MONTH,
  computeStreak, computeWeekStreak, earnedBadges,
} from "@spor-defteri/core/streak";
import { work, type WorkSet } from "@spor-defteri/core/training";
import { activityDates, homeActivityDates } from "@spor-defteri/core/yoga";
import { createExerciseMeta } from "./exerciseMuscles";
import { todaysProgramId, visiblePrograms } from "./programActions";
import { recovery } from "./progressStats";

type Entries = Parameters<typeof activityDates>[0];

export function streakNow(state: State, now: Date, meta = createExerciseMeta(state)) {
  if (state.streakMode === "off") return null;
  const dates = activityDates(state.entries as Entries, meta.focus(), meta.groupOf);
  const days = Object.keys(state.plan.days);
  if (state.streakMode === "week" || !days.length) {
    const r = computeWeekStreak(dates, state.goal, now);
    return { ...r, kind: "week" as const, count: r.weeks, done: r.goalMet,
      badges: WEEK_BADGES, earned: earnedBadges(r.best, WEEK_BADGES), freezes: WEEK_FREEZES_PER_MONTH };
  }
  const r = computeStreak(dates, days, state.goal, now);
  return { ...r, kind: "day" as const, count: r.days, done: r.doneToday,
    badges: BADGES, earned: earnedBadges(r.best), freezes: FREEZES_PER_MONTH };
}

export function homeSummary(state: State, now: Date) {
  const meta = createExerciseMeta(state);
  const today = ymd(now), monday = mondayOf(now), start = ymd(monday);
  monday.setDate(monday.getDate() + 6);
  const end = ymd(monday);
  const entries = state.entries as Entries;
  // Ana ekranda yoga da sayılır. Seri, seçili odağın hedef günlerini kullanır.
  const active = homeActivityDates(entries, meta.groupOf);
  const days = active.filter(d => d >= start && d <= end).length;
  const sets = entries.reduce((n, e) => e.date >= start && e.date <= end && meta.isSport(e.ex)
    ? n + work(e.sets).length : n, 0);
  const data = meta.liftOn() ? recovery(state, meta, now.getTime()) : null;
  const programs = visiblePrograms(state) as Program[];
  // todaysProgramId boş günde ilk programı döndürür. O gün önce toparlanma sırası geçerli.
  const planned = planOccurrences(state.plan, programs, today, today).length > 0;
  const id = planned ? todaysProgramId(state, now.getTime()) : null;
  const best = data?.ranked[0];
  const program = programs.find(p => p.id === id) ?? best?.p ?? programs[0];
  return { days, sets, trained: active.includes(today), streak: streakNow(state, now, meta),
    data, program, planned, readiness: planned ? undefined : best?.s };
}

export function logDate(value: unknown, today: string) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && value <= today && ymd(parse(value)) === value ? value : today;
}

export function latestSet(state: State, exercise?: string) {
  let latest: { ex: string; set: WorkSet; ts: number } | undefined;
  for (const e of state.entries) {
    if (!e.ex || !e.sets?.length || (exercise !== undefined && e.ex !== exercise)) continue;
    // Aynı gün aynı harekete set eklenince yalnız değişiklik damgası yenilenir.
    const ts = Number(e.u) || Number(e.ts) || 0;
    if (!latest || ts >= latest.ts) latest = { ex: e.ex, set: e.sets[e.sets.length - 1], ts };
  }
  return latest;
}

export function logExercise(state: State, value: unknown) {
  if (value === undefined) return latestSet(state)?.ex ?? "";
  if (typeof value !== "string" || !value.trim()) return "";
  return createExerciseMeta(state).allEx().some(item => item.name === value) ? value : "";
}
