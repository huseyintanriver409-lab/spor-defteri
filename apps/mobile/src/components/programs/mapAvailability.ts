import { mondayOf, ymd } from "@spor-defteri/core/dates";
import { weightsOf } from "@spor-defteri/core/musclemap";
import { isRot, progIdOn, WEEK_CODES, type Plan } from "@spor-defteri/core/plan";
import type { State } from "@spor-defteri/core/schema";
import type { ExerciseMeta } from "../../store/exerciseMuscles";

// Bitiş tarihi döngüyü kesebilir. Her planlı seansı bir kez görmek yeterli.
function scheduledIds(plan: Plan, planned: Set<string>, now: Date) {
  const ids = new Set<string>();
  const days = WEEK_CODES.filter(([code]) => plan.days[code]).length;
  if (!days || !planned.size) return ids;
  if (!plan.until) return planned;
  if (plan.until < ymd(now)) return ids;
  const date = mondayOf(now);
  const weeks = isRot(plan) ? Math.ceil(plan.rot!.length / days) : 1;
  for (let i = 0; i < 7 * weeks; i++, date.setDate(date.getDate() + 1)) {
    const day = ymd(date);
    if (day > plan.until) break;
    const id = progIdOn(plan, day);
    if (id) ids.add(id);
  }
  return ids;
}

export function programsWithMap(state: State, meta: ExerciseMeta, now = new Date()) {
  const plan: Plan = state.plan;
  const planned = new Set(isRot(plan) ? plan.rot! : Object.values(plan.days).map(d => d.prog));
  const scheduled = scheduledIds(plan, planned, now);
  // programGroup ile aynı ad öneki, kart başına listeyi yeniden taramadan.
  const groups = new Map<string, State["programs"]>();
  for (const p of state.programs) {
    const key = p.name?.includes(" · ") ? "group:" + p.name.split(" · ")[0] : "id:" + p.id;
    const group = groups.get(key) ?? [];
    group.push(p);
    groups.set(key, group);
  }
  const ids = new Set<string>();
  for (const group of groups.values()) {
    const inPlan = group.some(p => planned.has(p.id));
    if (group.some(p => (!inPlan || scheduled.has(p.id)) &&
      p.items?.some(({ ex, sets }: { ex: string; sets: number }) =>
        Number.isFinite(sets) && sets > 0 && Object.values(weightsOf(meta.musclesOf(ex)))
          .some(share => Number.isFinite(share) && share > 0)))) {
      for (const p of group) ids.add(p.id);
    }
  }
  return ids;
}
