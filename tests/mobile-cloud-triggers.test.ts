import { describe, expect, it } from "vitest";
import { DEFAULTS } from "@spor-defteri/core/schema";
import { createTriggers, planKey, shouldSyncOnForeground } from "../apps/mobile/src/cloud/triggers.ts";

function setup() {
  const state = DEFAULTS(), runs: string[] = [];
  state.programs = [{ id: "a", name: "A", items: [] }];
  const clock = { now: 1_000_000, last: 0 };
  let pending: { fn: () => void; ms: number } | null = null;
  const triggers = createTriggers({
    run: r => runs.push(r), key: () => planKey(state), lastSync: () => clock.last, now: () => clock.now,
    timers: { set: (fn, ms) => (pending = { fn, ms }), clear: id => { if (pending === id) pending = null; } },
  });
  const fire = () => { const p = pending; pending = null; p?.fn(); };
  return { state, runs, clock, triggers, fire, pending: () => pending };
}

describe("tetikler", () => {
  it("açılış, arka plan, antrenman bitişi ve 2 dakikadan uzun aradan sonra öne geliş", () => {
    const h = setup();
    h.triggers.opened();
    h.clock.last = h.clock.now - 120_000;
    h.triggers.appState("active");
    h.clock.last--;
    h.triggers.appState("active");
    h.triggers.appState("inactive");
    h.triggers.appState("background");
    h.triggers.workoutFinished();
    expect(h.runs).toEqual(["open", "foreground", "background", "workoutEnd"]);
    expect(shouldSyncOnForeground(0, 120_001)).toBe(true);
  });

  it("plan ve program değişimini 4 sn sonra bir kez çalıştırır; set kaydı ve damga saymaz", () => {
    const h = setup();
    h.triggers.opened();
    h.state.entries.push({ id: "e" });
    h.state.programs[0] = { ...h.state.programs[0], u: 5 };
    h.triggers.stateChanged();
    expect(h.pending()).toBeNull();
    h.state.plan = { ...h.state.plan, dur: 45 };
    h.triggers.stateChanged();
    h.state.programs[0] = { ...h.state.programs[0], name: "B" };
    h.triggers.stateChanged();
    expect(h.pending()!.ms).toBe(4000);
    h.fire();
    expect(h.runs).toEqual(["open", "planChange"]);
  });

  it("senkronun yazdığı değişiklik tetiklemez, bildirilmemiş kullanıcı değişikliği yutulmaz", () => {
    const h = setup();
    h.triggers.opened();
    const write = (dur: number) => {
      const before = planKey(h.state);
      h.state.plan = { ...h.state.plan, dur };
      h.triggers.own(before, planKey(h.state));
    };
    write(45);
    h.triggers.stateChanged();
    expect(h.pending()).toBeNull();
    h.state.plan = { ...h.state.plan, remind: 5 };
    write(50);
    h.triggers.stateChanged();
    expect(h.pending()).not.toBeNull();
    h.triggers.dispose();
    expect(h.pending()).toBeNull();
  });
});
