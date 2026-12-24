import { fmtNum, t } from "@spor-defteri/core/i18n";
import type { WorkSet } from "@spor-defteri/core/training";

const num = (v: unknown) => fmtNum(Number(v) || 0, { maximumFractionDigits: 2 });

/** Kardiyoda w dakika, r kilometredir. */
export function setText(s: WorkSet, cardio: boolean): string {
  if (Number(s.sec) > 0) return (Number(s.w) ? `${num(s.w)} ${t("log.u_kg")} · ` : "") + `${num(s.sec)} ${t("log.u_sec")}`;
  if (cardio) return [Number(s.w) ? `${num(s.w)} ${t("log.u_min")}` : "", Number(s.r) ? `${num(s.r)} ${t("log.u_km")}` : ""]
    .filter(Boolean).join(" · ") || "–";
  return `${num(s.w)} ${t("log.u_kg")} × ${num(s.r)}`;
}

/** Boş alandan uydurma set yazılmaz: eksikse kullanıcıya gösterilecek metnin anahtarı döner. */
export function readSet(w: number, amount: number, timed: boolean, cardio: boolean):
  { error: string } | { w: number; r: number } | { w: number; sec: number } {
  if (cardio) return w || amount ? { w, r: amount } : { error: "live.enter_time_or_dist" };
  const n = Math.round(amount);
  if (n < 1) return { error: timed ? "live.enter_time" : "live.enter_weight_reps" };
  return timed ? { w, sec: n } : { w, r: n };
}
