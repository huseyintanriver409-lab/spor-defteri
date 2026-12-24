import { baseSet, type Baseline } from "@spor-defteri/core/baseline";
import { resolveExerciseName } from "@spor-defteri/core/names";
import type { Stamped } from "@spor-defteri/core/schema";
import { sessionEntries, targetSets } from "@spor-defteri/core/session-load";
import { overloadDecision, repRange, work, type WorkSet } from "@spor-defteri/core/training";
import type { LiveItem } from "./f1Actions";

type Session = Parameters<typeof sessionEntries>[1];
type Row = Stamped & { id?: string; date?: string; ex?: string; sets?: WorkSet[] };
type Options = {
  entries: Row[];
  baseline?: Baseline;
  cardio?: boolean;
  yoga?: boolean;
  timed?: boolean;
  inc?: number;
  step?: number;
};

// Web equipOf sırası önemli: örneğin Goblet Squat 2, Hack Squat 5 kg.
function overloadStep(ex: string, yoga: boolean) {
  const n = resolveExerciseName(ex).toLowerCase();
  if (!yoga && !/smith/.test(n)) {
    if (/kettlebell|turkish/.test(n)) return 2;
    const other = /cable|pulldown|pushdown|face pull|crossover|pull-through|woodchop|pallof|slider|\bband|clamshell|medicine ball|slam|makine|machine|leg press|hack squat|pec deck|pendulum|belt squat|leg extension|leg curl|standing calf|seated calf|donkey|chest-supported|reverse pec|t-bar|glute-ham|reverse hyper|plate|sled|battle|wall ball|man maker|ab wheel/.test(n);
    if (!other && (!/curtsy/.test(n) || /dumbbell/.test(n)) &&
      /dumbbell|goblet|arnold|hammer curl|concentration|kickback|farmer|bulgarian|split squat|suitcase|lunge|step-up|spider|zottman|side bend|seal row|y-raise|lateral raise|front raise|rear delt|svend|pullover|wrist/.test(n)) return 2;
  }
  return /squat|deadlift|leg press|hip thrust|rack pull|romanian|calf/i.test(ex) ? 5 : 2.5;
}

export function liveSuggest(item: LiveItem, session: Session, {
  entries, baseline, cardio = false, yoga = false, timed = false, inc, step,
}: Options) {
  let previous: Row | undefined;
  let last: WorkSet | undefined;
  for (const row of entries) {
    if (row.ex !== item.ex || !row.date || !Array.isArray(row.sets)) continue;
    if (row.date < session.date && (!previous?.date || row.date > previous.date)) previous = row;
    if (row.date !== session.date) continue;
    const sets = row.sets;
    if (session.sessionId) {
      last = work(sets.filter(s => s.sid === session.sessionId)).at(-1) ?? last;
    } else if (sessionEntries([{ id: row.id ?? "", date: row.date, ex: item.ex, sets }], session).length) {
      last = work(sets).at(-1);
    }
  }
  const fallback = previous ? undefined : baseline?.[item.ex];
  const sets = work(previous?.sets ?? (fallback ? [baseSet(fallback)] : []));
  const range = repRange(item.reps);
  const count = targetSets(item);
  const base = sets[0];
  let weight = Number(base?.w) || 0;
  let amount = range.lo || Number(base?.r) || 0;
  let reason: "top" | "easy" | "hard" | "time" | null = null;
  let increment = 0;
  const defaultInc = overloadStep(item.ex, yoga || cardio);
  if (timed) {
    const seconds = sets.slice(0, count).map(s => Number(s.sec) || 0);
    amount = range.lo || Number(base?.sec) || 30;
    if (!yoga && count > 0 && seconds.length === count && seconds.every(s => s >= (range.lo || 30))) {
      amount = Math.max(...seconds) + 5;
      reason = "time";
    }
  } else if (count > 0) {
    const decision = overloadDecision(sets, count, range, cardio);
    reason = decision.hitTop ? "top" : decision.easy ? "easy" : decision.hard ? "hard" : null;
    if (decision.increase) {
      increment = Number(inc) || defaultInc;
      weight = Math.round((weight + increment) * 100) / 100;
    }
  }
  return {
    date: previous?.date ?? fallback?.date, fromBase: !!fallback, sets, reason, increment,
    weight, amount, weightStep: Number(step) || (defaultInc === 2 ? 2 : 2.5),
    input: {
      weight: last ? Number(last.w) || 0 : weight,
      amount: Number(last?.sec ?? last?.r) || amount,
      rir: last?.rir != null && last.rir !== "" ? Number(last.rir) : 2,
    },
  };
}

export type LiveSuggestion = ReturnType<typeof liveSuggest>;
