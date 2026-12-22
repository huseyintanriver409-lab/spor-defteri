import { canDo } from "@spor-defteri/core/equipment";
import { CARDIO, LIB, YOGA } from "@spor-defteri/core/library";
import { WEIGHTS } from "@spor-defteri/core/muscledata";
import { MAIN_SHARE, type Muscles } from "@spor-defteri/core/musclemap";
import { resolveExerciseName } from "@spor-defteri/core/names";
import type { State } from "@spor-defteri/core/schema";
import { timedExercise } from "@spor-defteri/core/training";
import { sportGroup } from "@spor-defteri/core/yoga";

type Exercise = { name: string; group: string; custom?: boolean };
type Assignment = Muscles & { ex: string };
type Rule = [RegExp, string[], string[]];

// Web exercises.js ile aynı sıra. Yalnız pay verisi olmayan hareketlerde ilk eşleşme kullanılır.
const MUSCLE_RULES: Rule[] = [
  [/calf|tibialis/, ["Baldır"], []],
  [/lateral raise|y-raise|upright row/, ["Yan Omuz"], ["Trapez"]],
  // dış rotasyon: rotator manşet (infraspinatus, teres minör); face pull ikisini de çalıştırır
  [/external rotation|cuban/, ["Rotator Manşet"], ["Arka Omuz"]],
  [/face pull/, ["Arka Omuz"], ["Trapez","Rotator Manşet"]],
  [/rear delt|reverse pec/, ["Arka Omuz"], ["Trapez"]],
  [/front raise/, ["Ön Omuz"], []],
  [/shoulder press|overhead press|arnold|push press|handstand|standing dumbbell press/, ["Ön Omuz"], ["Yan Omuz","Triceps"]],
  [/close-grip bench|jm press|diamond|dips \(triceps\)|triceps dip|bench dips/, ["Triceps"], ["Göğüs","Ön Omuz"]],
  [/pullover/, ["Lat"], ["Göğüs"]],
  [/fly|crossover|pec deck/, ["Göğüs"], ["Ön Omuz"]],
  [/romanian|stiff-leg|rdl|good morning/, ["Hamstring","Kalça"], ["Bel"]],
  [/deadlift|rack pull/, ["Kalça","Hamstring","Bel"], ["Quadriceps","Trapez","Önkol"]],
  [/shrug/, ["Trapez"], ["Önkol"]],
  [/back extension|superman|reverse hyper/, ["Bel"], ["Kalça","Hamstring"]],
  [/chin-up/, ["Lat","Biceps"], ["Arka Omuz"]],
  [/pull-up|barfiks|pulldown|straight-arm|muscle-up/, ["Lat"], ["Biceps","Arka Omuz"]],
  [/row/, ["Lat","Trapez"], ["Biceps","Arka Omuz"]],
  [/leg extension|sissy/, ["Quadriceps"], []],
  [/lunge|split squat|step-up|pistol/, ["Quadriceps","Kalça"], ["Hamstring"]],
  [/leg curl|nordic|glute-ham/, ["Hamstring"], ["Baldır"]],
  [/adduction/, ["İç Bacak"], []],
  [/hip thrust|glute bridge|kickback \(kalça\)|glute kickback|frog|pull-through|abduction/, ["Kalça"], ["Hamstring"]],
  [/swing/, ["Kalça","Hamstring"], ["Bel"]],
  [/clean|snatch|jerk/, ["Kalça","Quadriceps","Trapez"], ["Ön Omuz","Hamstring"]],
  [/thruster|wall ball/, ["Quadriceps","Ön Omuz"], ["Kalça","Triceps"]],
  [/squat|leg press|wall sit/, ["Quadriceps"], ["Kalça"]],
  [/farmer|dead hang|wrist|pinch/, ["Önkol"], ["Trapez"]],
];
const GROUP_MUSCLES: Record<string, [string[], string[]]> = {
  "Göğüs":[["Göğüs"],["Ön Omuz","Triceps"]], "Sırt":[["Lat"],["Biceps"]], "Omuz":[["Ön Omuz","Yan Omuz"],[]],
  "Biceps":[["Biceps"],["Önkol"]], "Triceps":[["Triceps"],[]], "Önkol & Kavrama":[["Önkol"],[]],
  "Bacak (Ön)":[["Quadriceps"],["Kalça"]], "Arka Bacak & Kalça":[["Hamstring","Kalça"],[]], "Baldır":[["Baldır"],[]],
  "Karın & Core":[["Karın"],[]]
};
// karın hareketleri: yan karın (oblik) ağırlıklı olanlar ayrı
const CORE_RULES: Rule[] = [[/twist|side plank|woodchop|side bend|bicycle|pallof|windshield/, ["Oblik"], ["Karın"]]];

function assignment(name: string, group: string, w?: Record<string, number>): Assignment {
  // Boş pay nesnesi de açık bir atamadır (ör. Tibialis Raise).
  if (w) {
    const keys = Object.keys(w);
    return {
      ex: name,
      p: keys.filter(m => w[m] >= MAIN_SHARE),
      s: keys.filter(m => w[m] < MAIN_SHARE && w[m] >= 0.2),
      w,
    };
  }
  const lower = name.toLowerCase();
  const rules = group === "Karın & Core" ? CORE_RULES : sportGroup(group) ? MUSCLE_RULES : [];
  const rule = rules.find(([re]) => re.test(lower));
  if (rule) return { ex: name, p: rule[1], s: rule[2] };
  const [p, s] = GROUP_MUSCLES[group] ?? [[], []];
  return { ex: name, p, s };
}

/** Bir state anlık görüntüsü için oluşturulur. State değişince yeniden oluşturulmalıdır. */
export function createExerciseMeta(state: State) {
  const all: Exercise[] = [];
  const groups = new Map<string, string>();
  function add(ex: Exercise) {
    all.push(ex);
    // f1Actions.exerciseGroup gibi önce kütüphane, sonra ilk özel kayıt.
    if (!groups.has(ex.name)) groups.set(ex.name, ex.group);
  }
  for (const [group, names] of Object.entries(LIB)) {
    for (const name of names) add({ name, group });
  }
  const equipment = new Map<string, string[]>();
  for (const { name, group, need } of state.custom) {
    add({ name, group, custom: true });
    if (Array.isArray(need) && !equipment.has(name)) equipment.set(name, need);
  }

  const resolved = new Map<string, string>();
  function resolve(name: string): string {
    const cached = resolved.get(name);
    if (cached !== undefined) return cached;
    const canonical = resolveExerciseName(name);
    resolved.set(name, canonical);
    return canonical;
  }
  const groupOf = (name: string) => groups.get(resolve(name)) ?? "Diğer";
  const isCardio = (name: string) => groupOf(name) === CARDIO;
  const isYoga = (name: string) => groupOf(name) === YOGA;
  const isSport = (name: string) => sportGroup(groupOf(name));
  const timed = new Map<string, boolean>();
  function isTimed(name: string): boolean {
    const cached = timed.get(name);
    if (cached !== undefined) return cached;
    const result = timedExercise(name, isCardio(name), isYoga(name), state.exPrefs[name]?.timed);
    timed.set(name, result);
    return result;
  }

  const assignments = new Map<string, Assignment>();
  function musclesOf(name: string): Assignment {
    const cached = assignments.get(name);
    if (cached) return cached;
    const w = Object.hasOwn(state.exMuscles ?? {}, name) ? state.exMuscles[name] : WEIGHTS[resolve(name)];
    const result = assignment(name, groupOf(name), w);
    assignments.set(name, result);
    return result;
  }

  const focus = (): "lift" | "yoga" | "both" => {
    const value = state.prefs.focus;
    return value === "lift" || value === "yoga" ? value : "both";
  };
  const yogaOn = () => focus() !== "lift";
  const liftOn = () => focus() !== "yoga";
  const groupShown = (g: string) => g === YOGA ? yogaOn() : liftOn() || g === CARDIO || g === "Diğer";
  let discoverable: Exercise[] | undefined;
  function discoverableEx(): Exercise[] {
    return discoverable ??= all.filter(({ name, group }) => {
      if (!groupShown(group)) return false;
      if (isCardio(name) || isYoga(name)) return true;
      const need = equipment.get(name);
      return canDo(name, state.prefs.equip || [], need ? [{ name, need }] : []);
    });
  }
  return {
    groupOf, musclesOf, isSport, isCardio, isYoga, isTimed,
    focus, liftOn, yogaOn, groupShown, allEx: () => all, discoverableEx,
  };
}

export type ExerciseMeta = ReturnType<typeof createExerciseMeta>;
