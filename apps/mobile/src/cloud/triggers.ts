// Ne zaman eşitlenir: açılış, öne geliş (>2 dk), arka plan, antrenman bitişi, plan/program değişiminden 4 sn sonra.
import type { State } from "@spor-defteri/core/schema";

export const DEBOUNCE_MS = 4000;
export const FOREGROUND_GAP_MS = 2 * 60e3;
export type Trigger = "open" | "foreground" | "background" | "workoutEnd" | "planChange" | "manual";

export const shouldSyncOnForeground = (last: number, now: number) => now - last > FOREGROUND_GAP_MS;

// "u" kayıt damgasıdır: yalnız damga değişti diye tetiklenmesin
export const planKey = (state: State) =>
  JSON.stringify([state.plan, state.programs.map(({ u, ...program }) => program)]);

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(id: any): void;
}
export interface TriggerDeps {
  run(reason: Trigger): void;
  key(): string;
  lastSync(): number;
  now(): number;
  timers?: Timers;
}

export function createTriggers(deps: TriggerDeps) {
  const timers = deps.timers ?? { set: (fn: () => void, ms: number) => setTimeout(fn, ms), clear: (id: any) => clearTimeout(id) };
  let seen: string | undefined, timer: unknown;
  const cancel = () => {
    if (timer !== undefined) timers.clear(timer);
    timer = undefined;
  };
  return {
    // state yüklendikten sonra bir kez
    opened() { seen = deps.key(); deps.run("open"); },
    appState(next: string) {
      if (next === "active") {
        if (shouldSyncOnForeground(deps.lastSync(), deps.now())) deps.run("foreground");
      } else if (next === "background") deps.run("background");
    },
    workoutFinished() { deps.run("workoutEnd"); },
    // her state değişiminde çağrılabilir: yalnız plan ya da program değiştiyse sayar
    stateChanged() {
      const key = deps.key();
      if (seen === undefined) { seen = key; return; }
      if (key === seen) return;
      seen = key;
      cancel();
      timer = timers.set(() => { timer = undefined; deps.run("planChange"); }, DEBOUNCE_MS);
    },
    // Senkronun kendi yazdığı değişiklik tetik doğurmaz. Henüz bildirilmemiş kullanıcı değişikliği yutulmaz.
    own(before: string, after: string) { if (seen === before) seen = after; },
    dispose: cancel,
  };
}
