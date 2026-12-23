/* Kayıt zinciri ve senkron motorunun köprüsü (React'siz). AppStoreContext kullanır.
   State yerinde değişir; her persist onu damgalayıp yazar. Nesnenin kendisi yalnız replace ve
   yedek içe aktarmada değişir: o zaman anlık görüntü çağrı anında alınır, eski nesnenin bekleyen
   yazımları atlanır (yenisinin üstüne yazmasınlar). */
import { takeSnapshot, type Snapshot, type State } from "@spor-defteri/core/schema";
import { loadAppState, saveAppState, STORAGE_KEY, type KeyValueStore } from "@spor-defteri/core/storage";
import { loadDevice, SYNC_KEY } from "../cloud/device";
import { applyBackupImport, type BackupImportResult } from "./f1Actions";

export const UNREADABLE_KEY = STORAGE_KEY + ".okunamadi";

export function createStatePersistence(storage: KeyValueStore, initial: State, publish: (state: State) => void) {
  let state = initial;
  let snapshot: Snapshot | null = null;
  let chain: Promise<void> = Promise.resolve();
  let loading: Promise<void> = Promise.resolve();
  let generation = 0, epoch = 0;
  // son kayıt başarısızsa
  let failure: { error: unknown } | null = null;
  // Açılış yüklemesi başarısızsa sonraki kayıtlar silmez: eldeki state gerçek veri değil, oturum boyunca
  // eşitlenmez. Yalnız kullanıcının geçerli bir yedekle "Değiştir"i kaldırır.
  let loadFailure: { error: unknown } | null = null;

  // Okunamayan ham veri sonraki kayıtla ezilmeden ayrı anahtara kopyalanır (elle kurtarılabilsin)
  async function keepUnreadable() {
    const raw = await storage.get(STORAGE_KEY);
    if (raw) await storage.set(UNREADABLE_KEY, raw);
  }

  // Uygulama verisi okunamadı: sonraki başarılı eşitleme ilk eşitleme sayılsın (bulut ayarları kazanır),
  // yoksa neredeyse boş ayarlar daha yeni görünüp Drive'daki planı ezer. Hesap ve tercihler kalır.
  async function forgetLastSync() {
    const raw = await storage.get(SYNC_KEY);
    if (!raw) return;
    const device = loadDevice({ get: () => raw, set: () => {} });
    await storage.set(SYNC_KEY, JSON.stringify({ ...device, last: 0 }));
  }

  // Dönen promise yazılamazsa reddeder; zincir kırılmaz, yok saymak güvenlidir
  function persist(next: State, reset = false): Promise<void> {
    if (reset) {
      generation++;
      snapshot = takeSnapshot(next);
    }
    state = next;
    publish(next);
    const gen = generation;
    const job = chain.then(async () => {
      if (gen !== generation) return;
      const saved = await saveAppState(storage, next, snapshot);
      if (gen === generation) snapshot = saved;
      failure = null;
    });
    chain = job.catch(error => { failure = { error }; });
    return job;
  }

  return {
    load(): Promise<State> {
      const result = loadAppState(storage).then(loaded => {
        state = loaded.state;
        snapshot = loaded.snapshot;
        failure = loadFailure = null;
        return state;
      }, async error => {
        loadFailure = { error };
        try { await keepUnreadable(); } catch { /* asıl yükleme hatası korunur */ }
        try { await forgetLastSync(); } catch { /* asıl yükleme hatası korunur */ }
        throw error;
      });
      loading = result.then(() => {}, () => {});
      return result;
    },
    persist,
    importBackup(rawJson: string, mode: "merge" | "replace", now = Date.now()): BackupImportResult {
      const res = applyBackupImport(state, rawJson, mode, snapshot, now);
      if (res.ok) {
        if (mode === "replace") {
          epoch++;
          loadFailure = null;
        }
        void persist(res.state, true);
      }
      return res;
    },
    // Senkron motorunun StoreBridge'i (cloud/engine.ts)
    async flush(): Promise<void> {
      await loading;
      let seen: Promise<void>;
      do {
        seen = chain;
        await seen;
      } while (seen !== chain);
      if (loadFailure) throw loadFailure.error;
      if (failure) throw failure.error;
    },
    getState: () => state,
    epoch: () => epoch,
    replace: (next: State) => persist(next, true),
    commit: () => persist(state),
  };
}
export type StatePersistence = ReturnType<typeof createStatePersistence>;
