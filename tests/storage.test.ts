import { describe, it, expect } from "vitest";
import {
  STORAGE_KEY, loadAppState, saveAppState, validateImportPayload, type KeyValueStore,
} from "@spor-defteri/core/storage";
import { SCHEMA } from "@spor-defteri/core/schema";
import { inspectAppDataFile } from "@spor-defteri/sync/drive";

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    get: k => data.get(k) ?? null,
    set: (k, v) => { data.set(k, v); },
    remove: k => { data.delete(k); },
  };
}

describe("core/storage", () => {
  it("loadAppState boş depoda varsayılan şema v2 ve anlık görüntü döndürür", async () => {
    const store = memoryStore();
    const { state, snapshot, found } = await loadAppState(store);
    expect(found).toBe(false);
    expect(state.v).toBe(SCHEMA);
    expect(state.entries).toEqual([]);
    expect(snapshot.entries.size).toBe(0);
  });

  it("loadAppState mevcut veriyi withDefaults ile yükseltir ve saveAppState kaydetmeden önce stampChanges uygular", async () => {
    const store = memoryStore({
      [STORAGE_KEY]: JSON.stringify({
        v: 1,
        entries: [{ id: "e1", date: "2026-11-01", ex: "Bench Press (Barbell)", sets: [{ w: 80, r: 8 }] }],
      }),
    });
    const { state, snapshot, found } = await loadAppState(store);
    expect(found).toBe(true);
    expect(state.v).toBe(SCHEMA);
    expect(state.entries[0].u).toBe(1);

    state.entries.push({ id: "e2", date: "2026-11-02", ex: "Back Squat", sets: [{ w: 100, r: 5 }] });
    state.goal = 4;
    const nextSnap = await saveAppState(store, state, snapshot, { now: 123456 });

    expect(state.entries[1].u).toBe(123456);
    expect(state.settingsU).toBe(123456);
    expect(nextSnap.entries.size).toBe(2);

    const persisted = JSON.parse(store.data.get(STORAGE_KEY)!);
    expect(persisted.entries[1].u).toBe(123456);
    expect(persisted.settingsU).toBe(123456);
  });

  it("validateImportPayload şema sürümü ve alan tiplerini doğrular", () => {
    expect(validateImportPayload(null)).toEqual({ ok: false, error: expect.any(String) });
    expect(validateImportPayload([])).toEqual({ ok: false, error: expect.any(String) });
    expect(validateImportPayload({})).toEqual({ ok: false, error: expect.any(String) });
    expect(validateImportPayload({ v: 99, entries: [] })).toEqual({ ok: false, error: expect.stringContaining("99") });
    expect(validateImportPayload({ v: 2, entries: "bad" })).toEqual({ ok: false, error: expect.stringContaining("entries") });
    expect(validateImportPayload({ v: 2, profile: [] })).toEqual({ ok: false, error: expect.stringContaining("profile") });

    const okV2 = validateImportPayload({ v: 2, entries: [{ id: "e1", date: "2026-11-01", ex: "Deadlift", sets: [] }] });
    expect(okV2.ok).toBe(true);
    if (okV2.ok) {
      expect(okV2.state.v).toBe(SCHEMA);
      expect(okV2.state.entries).toHaveLength(1);
    }

    const okV1 = validateImportPayload({ entries: [{ id: "e1", date: "2026-11-01", ex: "Deadlift", sets: [] }] });
    expect(okV1.ok).toBe(true);
    if (okV1.ok) expect(okV1.state.v).toBe(SCHEMA);
  });
});

describe("sync/drive inspectAppDataFile (salt-okunur)", () => {
  it("dosya yoksa yazma yapmadan exists: false döndürür", async () => {
    const calls: { url: string; method?: string }[] = [];
    const fetchFn: any = async (url: string, init?: { method?: string }) => {
      calls.push({ url, method: init?.method });
      return { ok: true, status: 200, json: async () => ({ files: [] }), text: async () => "" };
    };
    const res = await inspectAppDataFile("tok", fetchFn);
    expect(res).toEqual({ exists: false, totalMatchingFiles: 0, fileId: null, modifiedTime: null, content: null });
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBeUndefined();
  });

  it("dosya varsa kimlik, modifiedTime ve içeriği yazmadan okur", async () => {
    const calls: { url: string; method?: string }[] = [];
    const fetchFn: any = async (url: string, init?: { method?: string }) => {
      calls.push({ url, method: init?.method });
      if (url.includes("spaces=appDataFolder")) {
        return {
          ok: true, status: 200,
          json: async () => ({ files: [{ id: "f-42", modifiedTime: "2026-12-14T10:00:00Z" }] }),
          text: async () => "",
        };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => '{"v":2}' };
    };
    const res = await inspectAppDataFile("tok", fetchFn);
    expect(res).toEqual({ exists: true, totalMatchingFiles: 1, fileId: "f-42", modifiedTime: "2026-12-14T10:00:00Z", content: '{"v":2}' });
    expect(calls).toHaveLength(2);
    expect(calls.every(c => c.method === undefined)).toBe(true);
  });
});
