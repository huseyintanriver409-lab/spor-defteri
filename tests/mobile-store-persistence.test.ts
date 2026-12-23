import { describe, expect, it } from "vitest";
import { DEFAULTS, type State } from "@spor-defteri/core/schema";
import { STORAGE_KEY } from "@spor-defteri/core/storage";
import { createStatePersistence, UNREADABLE_KEY } from "../apps/mobile/src/store/persistence.ts";

const entry = (id: string) => ({ id, date: "2026-12-23", ex: "Deadlift", sets: [{ w: 1, r: 1 }] });

async function setup() {
  const kv = new Map<string, string>();
  const disk = { fail: false, gate: null as null | Promise<void>, writes: 0 };
  const published: State[] = [];
  const store = createStatePersistence({
    get: k => kv.get(k) ?? null,
    set: async (k, v) => {
      await disk.gate;
      if (disk.fail) throw new Error("disk");
      disk.writes++;
      kv.set(k, v);
    },
    remove: k => { kv.delete(k); },
  }, DEFAULTS(), s => published.push(s));
  await store.load();
  return { store, disk, published, stored: () => JSON.parse(kv.get(STORAGE_KEY)!) as State };
}

describe("kayıt zinciri", () => {
  it("replace anlık görüntüyü çağrı anında alır: hemen ardından yapılan değişiklik damgalanır", async () => {
    const { store, stored, published } = await setup();
    const next = DEFAULTS();
    next.entries = [entry("kept")];
    const written = store.replace(next);
    expect(store.getState()).toBe(next);
    expect(published).toEqual([next]);
    next.entries.push(entry("late"));
    await written;
    expect(stored().entries.map(e => [e.id, typeof e.u])).toEqual([["kept", "undefined"], ["late", "number"]]);
  });

  it("replace eski nesnenin bekleyen yazımını atlar", async () => {
    const { store, stored, disk } = await setup();
    const old = store.getState();
    old.entries.push(entry("old"));
    void store.commit();
    const next = DEFAULTS();
    next.entries = [entry("new")];
    await store.replace(next);
    await store.flush();
    expect(disk.writes).toBe(1);
    expect(stored().entries.map(e => e.id)).toEqual(["new"]);
    expect(stored().deleted).toEqual([]);
    // sonraki kayıt yeni anlık görüntüye göre damgalar
    store.getState().entries = [];
    await store.commit();
    expect(stored().deleted.map(d => d.k)).toEqual(["new"]);
  });

  it("flush, beklerken eklenen kayıt dahil zincir bitene dek bekler", async () => {
    const { store, disk, stored } = await setup();
    let open!: () => void;
    disk.gate = new Promise<void>(resolve => { open = resolve; });
    void store.commit();
    let flushed = false;
    const flush = store.flush().then(() => { flushed = true; });
    await Promise.resolve();
    store.getState().entries.push(entry("during"));
    void store.commit();
    expect(flushed).toBe(false);
    open();
    await flush;
    expect(stored().entries.map(e => e.id)).toEqual(["during"]);
  });

  it("yazma hatasında commit ve flush reddeder; sonraki başarılı kayıtla düzelir", async () => {
    const { store, disk, stored } = await setup();
    disk.fail = true;
    store.getState().entries.push(entry("x"));
    await expect(store.commit()).rejects.toThrow("disk");
    await expect(store.flush()).rejects.toThrow("disk");
    // sonucu yok sayılan kayıt zinciri kırmaz
    void store.persist(store.getState());
    await expect(store.flush()).rejects.toThrow("disk");
    disk.fail = false;
    await store.commit();
    await expect(store.flush()).resolves.toBeUndefined();
    expect(stored().entries[0].u).toBeTypeOf("number");
  });

  it("açılış yüklemesi başarısızsa flush reddeder (boş state eşitlenmez)", async () => {
    const store = createStatePersistence(
      { get: () => "{bozuk", set: () => {}, remove: () => {} }, DEFAULTS(), () => {});
    const load = store.load();
    await expect(store.flush()).rejects.toThrow();
    await expect(load).rejects.toThrow();
  });

  it("yükleme hatası sonraki başarılı kayıtla silinmez; yalnız geçerli yedekle Değiştir kaldırır", async () => {
    let raw = "{bozuk";
    const store = createStatePersistence(
      { get: () => raw, set: (_, v) => { raw = v; }, remove: () => {} }, DEFAULTS(), () => {});
    await expect(store.load()).rejects.toThrow();
    await store.commit();
    store.getState().rest = 61;
    await store.commit();
    await expect(store.flush()).rejects.toThrow();
    const backup = JSON.stringify(DEFAULTS());
    store.importBackup(backup, "merge");
    await expect(store.flush()).rejects.toThrow();
    expect(store.importBackup("{", "replace").ok).toBe(false);
    await expect(store.flush()).rejects.toThrow();
    expect(store.importBackup(backup, "replace").ok).toBe(true);
    await expect(store.flush()).resolves.toBeUndefined();
  });

  it("yükleme hatasında hesap hiç bağlanmadıysa eşitleme durumu yazılmaz", async () => {
    const writes: string[] = [];
    const store = createStatePersistence(
      { get: k => k === STORAGE_KEY ? "{bozuk" : null, set: k => { writes.push(k); }, remove: () => {} },
      DEFAULTS(), () => {});
    await expect(store.load()).rejects.toThrow();
    // yalnız okunamayan ham verinin kopyası
    expect(writes).toEqual([UNREADABLE_KEY]);
  });

  it("epoch yalnız yedekten Değiştir ile artar", async () => {
    const { store } = await setup();
    const raw = JSON.stringify(DEFAULTS());
    await store.replace(DEFAULTS());
    await store.commit();
    store.importBackup(raw, "merge");
    expect(store.epoch()).toBe(0);
    expect(store.importBackup("{", "replace").ok).toBe(false);
    expect(store.epoch()).toBe(0);
    store.importBackup(raw, "replace");
    expect(store.epoch()).toBe(1);
  });

  it("okunamayan veri sonraki kayıtla kaybolmaz", async () => {
    const kv = new Map([[STORAGE_KEY, "{bozuk"]]);
    const store = createStatePersistence({ get: k => kv.get(k) ?? null, set: (k, v) => { kv.set(k, v); },
      remove: k => { kv.delete(k); } }, DEFAULTS(), () => {});
    await expect(store.load()).rejects.toThrow();
    await store.commit();
    expect(kv.get(STORAGE_KEY)).not.toBe("{bozuk");
    expect(kv.get(UNREADABLE_KEY)).toBe("{bozuk");
  });
});
