import { warmupSets } from "@spor-defteri/core/training";

export interface WarmupStep {
  w: number;
  r: number;
}

export interface WorkBackup {
  w: number;
  r: number;
}

export interface WarmupSelectionResult {
  workBackup: WorkBackup;
  next: { w: number; r: number; t: "w" };
  activeIndex: number;
}

export interface AfterWarmupResult {
  done: boolean;
  canSkipToWork: boolean;
  workBackup: WorkBackup | null;
  next: { w: number; r: number; t: "w" | "" } | null;
  nextIndex: number | null;
}

export interface SkipWarmupResult {
  workBackup: null;
  next: { w: number; r: number; t: "" };
}

/**
 * Çalışma kilosu ve bar ağırlığına göre ısınma planını üretir.
 */
export function buildWarmupPlan(workWeight: number, bar: number): WarmupStep[] {
  if (!(workWeight > 0)) return [];
  return warmupSets(workWeight, bar);
}

/**
 * Kullanıcı bir ısınma çipine dokunduğunda çalışma kilosunu/tekrarını yedekler
 * ve seçilen ısınma adımını (`t: "w"`) döner.
 */
export function startWarmupStep(
  plan: readonly WarmupStep[],
  index: number,
  currentWork: WorkBackup,
  existingBackup: WorkBackup | null = null,
): WarmupSelectionResult | null {
  const step = plan[index];
  if (!step) return null;
  const workBackup: WorkBackup = existingBackup
    ? { w: existingBackup.w, r: existingBackup.r }
    : { w: currentWork.w, r: currentWork.r };
  return {
    workBackup,
    next: { w: step.w, r: step.r, t: "w" },
    activeIndex: index,
  };
}

/**
 * Bir ısınma seti kaydedildikten sonraki adımı hesaplar.
 * - Plan devam ediyorsa sıradaki ısınma setini önerir ve `canSkipToWork: true` döner.
 * - Plan bittiyse `workBackup`'taki çalışma kilosuna ve `t: ""` (Normal) tipe döner.
 * - Rehber dışı manuel ısınma kaydında (`workBackup === null`) `next: null` döner (UI sadece tipi Normal'e sıfırlar).
 */
export function afterWarmupLogged(
  plan: readonly WarmupStep[],
  warmDoneCount: number,
  workBackup: WorkBackup | null,
): AfterWarmupResult {
  if (!workBackup) {
    return {
      done: true,
      canSkipToWork: false,
      workBackup: null,
      next: null,
      nextIndex: null,
    };
  }
  const nextStep = plan[warmDoneCount];
  if (nextStep) {
    return {
      done: false,
      canSkipToWork: true,
      workBackup,
      next: { w: nextStep.w, r: nextStep.r, t: "w" },
      nextIndex: warmDoneCount,
    };
  }
  return {
    done: true,
    canSkipToWork: false,
    workBackup: null,
    next: { w: workBackup.w, r: workBackup.r, t: "" },
    nextIndex: null,
  };
}

/**
 * Kalan ısınma setlerini atlayıp yedeklenmiş çalışma kilosuna ve Normal (`""`) tipe döner.
 */
export function skipRemainingWarmups(
  workBackup: WorkBackup | null,
): SkipWarmupResult | null {
  if (!workBackup) return null;
  return {
    workBackup: null,
    next: { w: workBackup.w, r: workBackup.r, t: "" },
  };
}
