import { describe, expect, it } from "vitest";
import { DEFAULTS, takeSnapshot } from "@spor-defteri/core/schema";
import { LIVE_IDLE_TIMEOUT_MS } from "@spor-defteri/core/live-timeout";
import {
  addExerciseToLive,
  addManualSet,
  applyBackupImport,
  applyStaleCheck,
  buildBackupPayload,
  completeLiveSet,
  deleteEntrySet,
  deleteSessionDuration,
  finishLiveSession,
  startLiveSession,
  updateSessionDuration,
} from "../apps/mobile/src/store/f1Actions.ts";

describe("mobile F1 actions", () => {
  it("adds manual sets, merges same date+ex, registers unknown custom exercise, and deletes entry when empty", () => {
    const state = DEFAULTS();
    const t0 = new Date(2026, 4, 10, 10, 0, 0).getTime();

    const e1 = addManualSet(state, { date: "2026-05-10", ex: "Bench Press (Barbell)", w: 80, r: 8, rir: 2 }, t0);
    expect(e1).not.toBeNull();
    expect(state.entries).toHaveLength(1);
    expect(state.custom).toHaveLength(0);

    const e2 = addManualSet(
      state,
      { date: "2026-05-10", ex: "Bench Press (Barbell)", w: 82.5, r: 6, note: "İyi hissettim" },
      t0 + 1000,
    );
    expect(e2?.id).toBe(e1?.id);
    expect(state.entries).toHaveLength(1);
    expect(state.entries[0].sets).toHaveLength(2);
    expect(state.entries[0].note).toBe("İyi hissettim");

    const customEntry = addManualSet(
      state,
      { date: "2026-05-10", ex: "Özel Hareketim", w: 20, r: 12 },
      t0 + 2000,
    );
    expect(customEntry).not.toBeNull();
    expect(state.custom).toEqual([{ name: "Özel Hareketim", group: "Diğer" }]);

    // Set silme: 2 setten 1'i kalır, sonra ikincisi silinince entry kalkar
    expect(deleteEntrySet(state, e1!.id, 0)).toBe(true);
    expect(state.entries.find(e => e.id === e1!.id)?.sets).toHaveLength(1);

    expect(deleteEntrySet(state, e1!.id, 0)).toBe(true);
    expect(state.entries.find(e => e.id === e1!.id)).toBeUndefined();
    expect(deleteEntrySet(state, "olmayan", 0)).toBe(false);
  });

  it("runs full live workout flow (free & program), tracks sets with sid, computes rest, and finishes session", () => {
    const state = DEFAULTS();
    state.programs.push({
      id: "p-push",
      name: "İtiş",
      items: [
        { ex: "Bench Press (Barbell)", sets: 3, reps: "8-10" },
        { ex: "Lateral Raise (Dumbbell)", sets: 3, reps: "12-15" },
      ],
    });

    const tStart = new Date(2026, 4, 11, 18, 0, 0).getTime();
    const live = startLiveSession(state, "p-push", tStart);
    expect(state.live).toBe(live);
    expect(state.active).toBe("p-push");
    expect(live.items).toHaveLength(2);
    expect(live.prog).toBe("p-push");

    // Yeni hareket ekleme ve idx güncelleme
    const addedIdx = addExerciseToLive(state, "Triceps Pushdown (Rope)", 4);
    expect(addedIdx).toBe(2);
    expect(live.idx).toBe(2);
    expect(live.items[2].sets).toBe(4);

    // Zaten ekli hareket eklenirse duplike etmez, idx'i ona alır
    expect(addExerciseToLive(state, "Bench Press (Barbell)")).toBe(0);
    expect(live.items).toHaveLength(3);
    expect(live.idx).toBe(0);

    // Isınma setinde dinlenme 0
    const warmRes = completeLiveSet(
      state,
      { ex: "Bench Press (Barbell)", w: 40, r: 8, t: "w" },
      tStart + 60_000,
    );
    expect(warmRes.ok).toBe(true);
    expect(warmRes.restSeconds).toBe(0);
    expect(warmRes.set?.sid).toBe(live.sessionId);

    // Çalışma setinde dinlenme > 0 ve item.done = 1
    const workRes = completeLiveSet(
      state,
      { ex: "Bench Press (Barbell)", w: 80, r: 8, rir: 1 },
      tStart + 180_000,
    );
    expect(workRes.ok).toBe(true);
    expect(workRes.restSeconds).toBeGreaterThan(0);
    expect(live.items[0].done).toBe(1);
    expect(live.lastSetAt).toBe(tStart + 180_000);

    // Bitirme
    const fin = finishLiveSession(state, tStart + 45 * 60_000);
    expect(fin.finished).toBe(true);
    expect(fin.session).not.toBeNull();
    expect(state.sessions).toHaveLength(1);
    expect(state.sessions[0].prog).toBe("p-push");
    expect(state.live).toBeNull();
    expect(state.active).toBeNull();

    // Set olmadan serbest antrenman bitirilirse session kaydı açılmaz
    const tFree = new Date(2026, 4, 12, 9, 0, 0).getTime();
    startLiveSession(state, null, tFree);
    const emptyFin = finishLiveSession(state, tFree + 10 * 60_000);
    expect(emptyFin.finished).toBe(true);
    expect(emptyFin.session).toBeNull();
    expect(state.sessions).toHaveLength(1);
  });

  it("auto-finishes stale live session after 2h idle timeout", () => {
    const state = DEFAULTS();
    const t0 = new Date(2026, 4, 13, 14, 0, 0).getTime();
    startLiveSession(state, null, t0);
    addExerciseToLive(state, "Back Squat");
    completeLiveSet(state, { ex: "Back Squat", w: 100, r: 5 }, t0 + 10 * 60_000);

    // 2 saat dolmadan kapanmaz
    const notYet = applyStaleCheck(state, t0 + 10 * 60_000 + LIVE_IDLE_TIMEOUT_MS - 1000);
    expect(notYet.resolved).toBe(false);
    expect(state.live).not.toBeNull();

    // 2 saat dolunca kapanır ve set olduğu için session kaydeder
    const stale = applyStaleCheck(state, t0 + 10 * 60_000 + LIVE_IDLE_TIMEOUT_MS);
    expect(stale.resolved).toBe(true);
    expect(stale.hadSets).toBe(true);
    expect(state.live).toBeNull();
    expect(state.active).toBeNull();
    expect(state.sessions).toHaveLength(1);

    // Setsiz stale oturum session eklemeden kapanır
    const t1 = new Date(2026, 4, 14, 14, 0, 0).getTime();
    startLiveSession(state, null, t1);
    const emptyStale = applyStaleCheck(state, t1 + LIVE_IDLE_TIMEOUT_MS);
    expect(emptyStale.resolved).toBe(true);
    expect(emptyStale.hadSets).toBe(false);
    expect(state.sessions).toHaveLength(1);
  });

  it("updates session duration within 1..720 min and preserves entries when deleting session duration", () => {
    const state = DEFAULTS();
    const t0 = new Date(2026, 4, 15, 17, 0, 0).getTime();
    startLiveSession(state, null, t0);
    completeLiveSet(state, { ex: "Deadlift", w: 120, r: 5 }, t0 + 5 * 60_000);
    finishLiveSession(state, t0 + 40 * 60_000);

    const sid = state.sessions[0].id;
    expect(updateSessionDuration(state, sid, 0)).toBe(false);
    expect(updateSessionDuration(state, sid, -10)).toBe(false);
    expect(updateSessionDuration(state, sid, 721)).toBe(false);
    expect(updateSessionDuration(state, sid, Number.NaN)).toBe(false);

    expect(updateSessionDuration(state, sid, 1)).toBe(true);
    expect(state.sessions[0].end - state.sessions[0].start).toBe(60_000);

    expect(updateSessionDuration(state, sid, 720)).toBe(true);
    expect(state.sessions[0].end - state.sessions[0].start).toBe(720 * 60_000);

    // Yalnız süre silinir, entries korunur!
    const entriesBefore = state.entries.length;
    const setsBefore = state.entries[0].sets.length;
    expect(deleteSessionDuration(state, sid)).toBe(true);
    expect(state.sessions).toHaveLength(0);
    expect(state.entries).toHaveLength(entriesBefore);
    expect(state.entries[0].sets).toHaveLength(setsBefore);
  });

  it("builds JSON backup without draft/live and imports with merge & replace modes", () => {
    const local = DEFAULTS();
    local.deviceId = "d-local-1";
    const t0 = new Date(2026, 4, 16, 12, 0, 0).getTime();
    addManualSet(local, { date: "2026-05-16", ex: "Bench Press (Barbell)", w: 70, r: 10 }, t0);
    local.draft = { ex: "Plank" };
    startLiveSession(local, null, t0 + 1000);

    const payload = buildBackupPayload(local, t0 + 5000);
    expect(payload.filename).toBe("spor-defteri-yedek-2026-05-16.json");
    expect(local.lastBackup).toBe(t0 + 5000);
    expect("draft" in payload.data).toBe(false);
    expect("live" in payload.data).toBe(false);

    // Geçersiz JSON ve geçersiz şema
    expect(applyBackupImport(local, "{bozuk", "merge", null).ok).toBe(false);
    expect(applyBackupImport(local, JSON.stringify({ foo: 1 }), "merge", null).ok).toBe(false);

    // Uzak yedek hazırla
    const remote = DEFAULTS();
    remote.deviceId = "d-remote-9";
    addManualSet(remote, { date: "2026-05-15", ex: "Pull-up", w: 0, r: 12 }, t0 - 10_000);
    const remoteJson = buildBackupPayload(remote, t0 - 5000).json;

    // Merge: iki kayıt birleşir, yerel deviceId korunur
    const snap = takeSnapshot(local);
    const mergedRes = applyBackupImport(local, remoteJson, "merge", snap, t0 + 10_000);
    expect(mergedRes.ok).toBe(true);
    if (mergedRes.ok) {
      expect(mergedRes.state.deviceId).toBe("d-local-1");
      expect(mergedRes.state.entries).toHaveLength(2);
      expect(mergedRes.stats?.added).toBe(1);
    }

    // Replace: yalnızca uzak kayıt kalır, yerel deviceId korunur, active/live/draft null olur
    const replacedRes = applyBackupImport(local, remoteJson, "replace", snap, t0 + 20_000);
    expect(replacedRes.ok).toBe(true);
    if (replacedRes.ok) {
      expect(replacedRes.state.deviceId).toBe("d-local-1");
      expect(replacedRes.state.entries).toHaveLength(1);
      expect(replacedRes.state.entries[0].ex).toBe("Pull-up");
      expect(replacedRes.state.active).toBeNull();
      expect(replacedRes.state.live).toBeNull();
      expect(replacedRes.state.draft).toBeNull();
    }
  });
});
