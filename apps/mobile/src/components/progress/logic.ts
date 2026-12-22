import { mondayOf, ymd } from "@spor-defteri/core/dates";
import { fmtNum, t } from "@spor-defteri/core/i18n";
import type { ExerciseMeta } from "../../store/exerciseMuscles";
import type { Metric } from "../../store/progressStats";

export const fmt = (n: number) => fmtNum(Math.round(n * 10) / 10);

export function fmtSec(seconds: number) {
  const s = Math.round(seconds || 0);
  return s < 60 ? t("exercises.sec_val", { n: s })
    : t("exercises.clock_val", { t: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` });
}

export function durText(ms: number) {
  const m = Math.round(ms / 60000);
  return m >= 60 ? t("exercises.dur_hm", { h: Math.floor(m / 60), m: m % 60 })
    : t("exercises.min_val", { n: m });
}

export function selectedWeek(now: number, offset: number) {
  const start = mondayOf(new Date(now));
  start.setDate(start.getDate() + 7 * Math.min(0, offset));
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return { start, end: ymd(end) };
}

export function measures(meta: ExerciseMeta, ex: string, requested: Metric) {
  const options: Metric[] = meta.isYoga(ex) || meta.isCardio(ex) ? []
    : meta.isTimed(ex) ? ["max", "sum"] : ["w", "e", "v"];
  const metric: Metric = options.includes(requested) ? requested : options[0] ?? (meta.isYoga(ex) ? "sum" : "w");
  return { options, metric };
}
