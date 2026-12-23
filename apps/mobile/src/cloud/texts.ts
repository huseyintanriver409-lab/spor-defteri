/* Google Takvim metinleri. apps/web/src/app/programs.js (progDetails, dayText, describeSession) ile
   BİREBİR aynı olmalı: ayrışırsa iki cihaz aynı etkinliği sürekli yeniden yazar. */
import type { Program, Session } from "@spor-defteri/core/calendar";
import { lang, t } from "@spor-defteri/core/i18n";
import { CARDIO, groupLabel } from "@spor-defteri/core/library";
import { programItems } from "@spor-defteri/core/program-data";
import { programName } from "@spor-defteri/core/programs";
import type { State } from "@spor-defteri/core/schema";
import { volume, work } from "@spor-defteri/core/training";
import { sportGroup } from "@spor-defteri/core/yoga";
import { durText, fmt, fmtSec } from "../components/progress/logic";
import { exerciseGroup } from "../store/f1Actions";

export const describeProgram = (p: Program) =>
  programItems(p).map(i => `• ${i.ex} — ${i.sets} × ${i.reps || "–"}`).join("\n") + "\n\nSpor Defteri";

// Hermes'te Intl pahalı: aynı sayı bir kez biçimlenir
const numbers = new Map<string, string>();
function num(n: number) {
  const key = lang() + n;
  let text = numbers.get(key);
  if (text === undefined) numbers.set(key, text = fmt(n));
  return text;
}

function setLabel(s: any, cardio: boolean) {
  if (s.sec != null) return `${fmtSec(+s.sec || 0)}${+s.w ? ` · +${t("exercises.kg_val", { n: num(+s.w) })}` : ""}`;
  if (cardio) return `${t("exercises.min_val", { n: num(+s.w || 0) })}${+s.r ? " · " + t("exercises.km_val", { n: num(+s.r) }) : ""}`;
  return `${t("exercises.kg_val", { n: num(+s.w || 0) })} × ${+s.r || 0}${s.rir != null && s.rir !== "" ? ` @${s.rir}` : ""}`;
}

export function describeSession(state: State, s: Session) {
  const day = state.entries.filter(e => e.date === s.date);
  const inSession = day.filter(e => e.ts! >= s.start - 5 * 60e3 && e.ts! <= s.end + 5 * 60e3);
  const list = (inSession.length ? inSession : day).sort((a, b) => a.ts! - b.ts!);
  const groups = new Map(list.map(e => [e, exerciseGroup(state, e.ex)]));
  const lifts = list.filter(e => sportGroup(groups.get(e)!));
  const details = list.map(e => `• ${e.ex}: ${e.sets.map((x: any) => setLabel(x, groups.get(e) === CARDIO)).join(", ")}`).join("\n") +
    (lifts.length ? `\n\n` + t("programs.day_total", {
      sets: lifts.reduce((n, e) => n + work(e.sets).length, 0),
      vol: fmt(lifts.reduce((n, e) => n + volume(e.sets), 0)),
    }) : "") + "\n\nSpor Defteri";
  const p = s.prog && state.programs.find(x => x.id === s.prog);
  const name = p ? programName(p as any) : [...new Set(groups.values())].map(groupLabel).join(", ");
  return { title: t("programs.workout_title", { name }), details: t("programs.session_dur", { dur: durText(s.end - s.start) }) + "\n\n" + details };
}
