import { canDo } from "@spor-defteri/core/equipment";
import { resolveExerciseName } from "@spor-defteri/core/names";
import { CARDIO, LIB, YOGA, fmt, state } from "./store.js";
import { WEIGHTS } from "@spor-defteri/core/muscledata";
import { MAIN_SHARE } from "@spor-defteri/core/musclemap";
import { TIMED_RE, timedExercise } from "@spor-defteri/core/training";
import { t } from "@spor-defteri/core/i18n";

import { activityDates, programVisible, sportGroup } from "@spor-defteri/core/yoga";
export const isSport = name => sportGroup(groupOf(name));
export const visiblePrograms = () => state.programs.filter(p => programVisible(focus(), p.items, groupOf));
export const goalDates = () => activityDates(state.entries, focus(), groupOf);
/* ---------- Exercise metadata ---------- */
export function allEx(){
  const list = [];
  for (const g in LIB) LIB[g].forEach(n => list.push({name:n, group:g}));
  state.custom.forEach(c => list.push({name:c.name, group:c.group, custom:true}));
  return list;
}
export function groupOf(name){ const resolved = resolveExerciseName(name); const e = allEx().find(x => x.name === resolved); return e ? e.group : "Diğer"; }
export const isCardio = name => groupOf(name) === CARDIO;
export const isYoga = name => groupOf(name) === YOGA;
// Ayarlar → Antrenman ayarları → "ne için kullanıyorsun": both | lift (yoga gizli) | yoga (ağırlık gizli; kardiyo ve özel hareketler kalır)
export const focus = () => ["lift", "yoga"].includes(state.prefs.focus) ? state.prefs.focus : "both";
export const yogaOn = () => focus() !== "lift";
export const liftOn = () => focus() !== "yoga";
export const groupShown = g => g === YOGA ? yogaOn() : liftOn() || g === CARDIO || g === "Diğer";
export const equipmentAllowed = name => isCardio(name) || isYoga(name) || canDo(name, state.prefs.equip || [], state.custom);
export const pickableEx = () => allEx().filter(e => groupShown(e.group));
export const discoverableEx = () => pickableEx().filter(e => equipmentAllowed(e.name));

// Kütüphanedeki hareketlerin kas payları araştırmadan gelir (src/core/muscledata.ts). Aşağıdaki kurallar yalnız
// kütüphanede olmayan (kullanıcının eklediği) hareketler içindir: yedek olarak ana kas 1, yardımcı 0,5 sayılır.
// [desen, ana kaslar, yardımcı kaslar] — ilk eşleşen kural geçerli
export const MUSCLE_RULES = [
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
export const GROUP_MUSCLES = {
  "Göğüs":[["Göğüs"],["Ön Omuz","Triceps"]], "Sırt":[["Lat"],["Biceps"]], "Omuz":[["Ön Omuz","Yan Omuz"],[]],
  "Biceps":[["Biceps"],["Önkol"]], "Triceps":[["Triceps"],[]], "Önkol & Kavrama":[["Önkol"],[]],
  "Bacak (Ön)":[["Quadriceps"],["Kalça"]], "Arka Bacak & Kalça":[["Hamstring","Kalça"],[]], "Baldır":[["Baldır"],[]],
  "Karın & Core":[["Karın"],[]]
};
// karın hareketleri: yan karın (oblik) ağırlıklı olanlar ayrı
const CORE_RULES = [[/twist|side plank|woodchop|side bend|bicycle|pallof|windshield/, ["Oblik"], ["Karın"]]];
export const MUSCLE_ORDER = ["Göğüs","Lat","Trapez","Bel","Ön Omuz","Yan Omuz","Arka Omuz","Biceps","Triceps","Önkol","Quadriceps","Hamstring","Kalça","İç Bacak","Baldır","Karın","Oblik","Rotator Manşet"];
export const _mCache = {};
// p: ana kaslar (pay ≥ 0,75), s: yardımcı kaslar (gösterim için pay ≥ 0,2), w: tüm paylar (set sayımı bunu kullanır)
const SHOW_MIN = .2;
export function musclesOf(name){
  const resolved = resolveExerciseName(name);
  // Read overrides before cache so synced changes and resets are immediately visible.
  const w = Object.hasOwn(state.exMuscles || {}, name) ? state.exMuscles[name] : WEIGHTS[resolved];
  // Explicit empty weights stay empty: Tibialis Raise targets a muscle absent from the drawing.
  if (w) { const ms = Object.keys(w);
    return { ex: name, p: ms.filter(m => w[m] >= MAIN_SHARE), s: ms.filter(m => w[m] < MAIN_SHARE && w[m] >= SHOW_MIN), w }; }
  if (_mCache[name]) return _mCache[name];
  const g = groupOf(name), n = name.toLowerCase();
  const def = GROUP_MUSCLES[g] ? { p: GROUP_MUSCLES[g][0], s: GROUP_MUSCLES[g][1] } : { p: [], s: [] };
  // kardiyo ve yogada kurallar uygulanmaz; karında yalnız oblik kuralı. Listede olmayan ("Diğer") hareketler de
  // adından tanınır (ör. "Dumbbell Overhead Press" → ön omuz); tanınmazsa kas haritasına girmez.
  const r = g === "Karın & Core" ? CORE_RULES.find(([re]) => re.test(n)) : [CARDIO, YOGA].includes(g) ? null : MUSCLE_RULES.find(([re]) => re.test(n));
  return _mCache[name] = { ex: name, ...(r ? { p: r[1], s: r[2] } : def) };
}
export const unmappedMuscles = name => name === "Tibialis Raise" && !Object.hasOwn(state.exMuscles || {}, name);
export const unassignedMuscles = name => {
  if (!isSport(name) || unmappedMuscles(name)) return false;
  const m = musclesOf(name);
  return m.w ? !Object.values(m.w).some(w => w > 0) : !m.p.length && !m.s.length;
};
export const unassignedExercises = items => [...new Set(items.map(i => i.ex).filter(Boolean))].filter(unassignedMuscles);
export const EQUIPS = ["Barbell","Dumbbell","Kablo","Makine","Smith","Kettlebell","Vücut Ağırlığı","Diğer","Kardiyo"];
export const HOME = ["Dumbbell","Kettlebell","Vücut Ağırlığı","Kardiyo"];
export function equipOf(name){
  const n = resolveExerciseName(name).toLowerCase(), g = groupOf(name);
  if (g === CARDIO) return "Kardiyo";
  if (g === YOGA) return "Vücut Ağırlığı";
  if (/smith/.test(n)) return "Smith";
  if (/kettlebell|turkish/.test(n)) return "Kettlebell";
  if (/cable|pulldown|pushdown|face pull|crossover|pull-through|woodchop|pallof/.test(n)) return "Kablo";
  if (/slider|\bband|clamshell|medicine ball|slam/.test(n)) return "Diğer";
  if (/makine|machine|leg press|hack squat|pec deck|pendulum|belt squat|leg extension|leg curl|standing calf|seated calf|donkey|chest-supported|reverse pec|t-bar|glute-ham|reverse hyper/.test(n)) return "Makine";
  if (/plate|sled|battle|wall ball|man maker|ab wheel/.test(n)) return "Diğer";
  if (/curtsy/.test(n) && !/dumbbell/.test(n)) return "Vücut Ağırlığı";
  if (/dumbbell|goblet|arnold|hammer curl|concentration|kickback|farmer|bulgarian|split squat|suitcase|lunge|step-up|spider|zottman|side bend|seal row|y-raise|lateral raise|front raise|rear delt|svend|pullover|wrist/.test(n)) return "Dumbbell";
  if (/şınav|push-up|barfiks|pull-up|chin-up|dips?\b|plank|crunch|mekik|sit-up|leg raise|knee raise|burpee|mountain|v-up|hollow|l-sit|dead bug|bird dog|superman|nordic|pistol|sissy|inverted|dead hang|glute bridge|frog|wall sit|muscle-up|box jump|handstand|dragon|tek bacak calf|single-leg calf|tibialis|back extension|russian|air squat|jump squat|bear crawl|toes-to-bar|copenhagen|reverse nordic|cossack|curtsy/.test(n)) return "Vücut Ağırlığı";
  if (g === "Diğer") return "Diğer";
  return "Barbell";
}
// kullanıcının eklediği, ekipmanı belirtilmemiş ve adından anlaşılamayan harekette varsayılan "Barbell" etiketi gösterilmez
export const equipShown = name => { const c = state.custom.find(x => x.name === name); return !(c && !(c.need || []).length && equipOf(name) === "Barbell" && !/barbell|halter|bench|deadlift/i.test(name)); };
export const equipTag = name => equipShown(name) ? `<span class="tag">${equipLabel(equipOf(name)).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]))}</span>` : "";
// set türleri: w = ısınma (istatistiklere girmez), d = drop set, f = tükenişe kadar
export const SET_TYPES = { w: t("exercises.set_w"), d: t("exercises.set_d"), f: t("exercises.set_f") };
export const TYPE_LETTER = { w: t("exercises.letter_w"), d: t("exercises.letter_d"), f: t("exercises.letter_f") };
// Süreli hareketler (plank, wall sit…): set { w: ek ağırlık, sec: süre, r: 0 }. r=0 olduğu için hacim, 1RM ve tekrar rekorlarına girmez.
export { TIMED_RE };
// yoga pozları da süreli; kullanıcı hareket ayarından değiştirebilir (exPrefs.timed)
export const timedByDefault = name => timedExercise(name, isCardio(name), isYoga(name));
export const isTimed = name => { return timedExercise(name, isCardio(name), isYoga(name), state.exPrefs[name]?.timed); };
export const fmtSec = s => { s = Math.round(+s || 0); return s < 60 ? t("exercises.sec_val", { n: s }) : t("exercises.clock_val", { t: `${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}` }); };
export const setLabel = (s, cardio) => s.sec != null ? `${fmtSec(s.sec)}${+s.w ? ` · +${t("exercises.kg_val", { n: fmt(+s.w) })}` : ""}`
  : cardio ? `${t("exercises.min_val", { n: fmt(+s.w||0) })}${+s.r ? " · "+t("exercises.km_val", { n: fmt(+s.r) }) : ""}`
  : `${t("exercises.kg_val", { n: fmt(+s.w||0) })} × ${+s.r||0}${s.rir != null && s.rir !== "" ? ` @${s.rir}` : ""}`;
export const durText = ms => { const m = Math.round(ms/60000); return m >= 60 ? t("exercises.dur_hm", { h: Math.floor(m/60), m: m%60 }) : t("exercises.min_val", { n: m }); };

// görünen ekipman adı (saklanan/equipOf değeri Türkçe kalır, yalnız görüntüde çevrilir)
export function equipLabel(e) {
  switch (e) {
    case "Barbell": return t("exercises.equip_barbell");
    case "Dumbbell": return t("exercises.equip_dumbbell");
    case "Kablo": return t("exercises.equip_cable");
    case "Makine": return t("exercises.equip_machine");
    case "Smith": return t("exercises.equip_smith");
    case "Kettlebell": return t("exercises.equip_kettlebell");
    case "Vücut Ağırlığı": return t("exercises.equip_bodyweight");
    case "Diğer": return t("exercises.equip_other");
    case "Kardiyo": return t("exercises.equip_cardio");
    default: return e;
  }
}
