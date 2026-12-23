import { parse, ymd } from "@spor-defteri/core/dates";
import { activeMoves, fillWeek, keepRotation, movePlanDay, planOccurrences, WEEK_CODES, type Plan } from "@spor-defteri/core/plan";
import type { State } from "@spor-defteri/core/schema";

export type PlanAction =
  | { type: "mode"; mode: "fixed" | "rot" }
  | { type: "day"; code: string; prog: string }
  | { type: "toggle"; code: string }
  | { type: "time"; code: string; time: string }
  | { type: "replace"; index: number; prog: string }
  | { type: "remove"; index: number }
  | { type: "add" | "shift" }
  | { type: "dur" | "remind"; value: string }
  | { type: "until"; date: string }
  | { type: "move"; origin: string; date: string; to: string };

// Takvim antrenman yapılmış güne plan yazmaz; oraya taşınan antrenman Google'dan kaybolur.
export function trainedDays(state: State) {
  const days = new Set<string>();
  for (const s of state.sessions) if (s.end) days.add(s.date);
  for (const e of state.entries) if (e.sets?.length) days.add(e.date);
  return days;
}

export function upcomingPlan(state: State, today: string) {
  const last = parse(today);
  last.setDate(last.getDate() + 13);
  const end = ymd(last), programs = state.programs as { id: string }[];
  const found = planOccurrences(state.plan, programs, today, end);
  // Pencerenin ötesine taşınanlar da geri alınabilsin: aradaki günler taranmaz, yalnız hedef tarihlere bakılır.
  const later = new Set(activeMoves(state.plan, programs).map(([, to]) => to).filter(to => to > end));
  for (const date of [...later].sort()) found.push(...planOccurrences(state.plan, programs, date, date));
  const rows = found.map(row => ({ ...row, done: false }));

  // Aynı gün önce programı eşleşen seansları ayır. Seansın setleri ikinci antrenman sayılmaz.
  const days = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!days.has(row.date)) days.set(row.date, []);
    days.get(row.date)!.push(row);
  }
  const counts = new Map<string, number>();
  for (const s of state.sessions) {
    const day = days.get(s.date);
    if (!s.end || !day) continue;
    counts.set(s.date, (counts.get(s.date) ?? 0) + 1);
    const match = day.find(row => !row.done && row.p.id === s.prog);
    if (match) match.done = true;
  }
  for (const e of state.entries) {
    if (days.has(e.date) && e.sets?.length && !counts.has(e.date)) counts.set(e.date, 1);
  }
  for (const [date, count] of counts) {
    const day = days.get(date)!;
    let left = count - day.filter(row => row.done).length;
    for (const row of day) {
      if (!left) break;
      if (!row.done) { row.done = true; left--; }
    }
  }
  // 14 günün ötesinde yalnız taşınanlar listelenir.
  return rows.filter(row => row.date <= end || row.origin !== row.date);
}

// Web renderPlan: keepRotation ve fillWeek yalnız kopyanın günlerini değiştirebilir.
export function nextPlan(state: State, action: PlanAction, now: number): Plan {
  const prev: Plan = state.plan;
  const plan = { ...prev, days: { ...prev.days } };
  const today = new Date(now);
  const rot = [...(prev.rot ?? [])];
  switch (action.type) {
    case "mode": {
      if ((prev.mode ?? "fixed") === action.mode) return plan;
      if (action.mode === "fixed") {
        fillWeek(plan, today);
        plan.mode = "fixed";
        return plan;
      }
      const used = new Set(WEEK_CODES.map(([c]) => prev.days[c]?.prog)
        .filter(id => id && state.programs.some(p => p.id === id)));
      plan.mode = "rot";
      plan.rot = used.size ? [...used] : state.programs.slice(0, 2).map(p => p.id);
      return keepRotation(plan, prev, today);
    }
    case "day": {
      const day = prev.days[action.code];
      if (action.prog) plan.days[action.code] = { ...day, prog: action.prog, time: day?.time || "19:00" };
      else delete plan.days[action.code];
      return plan;
    }
    case "time": {
      const day = prev.days[action.code];
      if (day) plan.days[action.code] = { ...day, time: action.time || "19:00" };
      return plan;
    }
    case "toggle":
      if (prev.days[action.code]) delete plan.days[action.code];
      else plan.days[action.code] = { prog: rot[0] || "", time: "19:00" };
      return keepRotation(plan, prev, today);
    case "replace":
      rot[action.index] = action.prog;
      break;
    case "remove":
      if (rot.length < 2) return plan;
      rot.splice(action.index, 1);
      break;
    case "add": {
      const next = state.programs.find(p => !rot.includes(p.id)) ?? state.programs[0];
      if (!next) return plan;
      rot.push(next.id);
      break;
    }
    case "shift":
      plan.shift = (prev.shift || 0) + 1;
      return fillWeek(plan, today);
    case "dur":
      plan.dur = Math.max(10, parseInt(action.value, 10) || 60);
      return plan;
    case "remind":
      plan.remind = Math.max(0, parseInt(action.value, 10) || 0);
      return plan;
    case "until":
      if (!action.date || action.date >= ymd(today)) plan.until = action.date;
      return plan;
    case "move": {
      // Pencere açıkken gün veya kayıtlar değişmiş olabilir.
      const from = ymd(today);
      if (action.to >= from && action.to !== action.date && !trainedDays(state).has(action.to) && upcomingPlan(state, from)
        .some(row => row.origin === action.origin && row.date === action.date && !row.done)) {
        movePlanDay(plan, action.origin, action.to, now, state.deviceId);
      }
      return plan;
    }
  }
  plan.rot = rot;
  return keepRotation(plan, prev, today);
}
