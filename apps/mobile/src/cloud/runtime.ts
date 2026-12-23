/* Motorun uygulamaya bağlanışı (React'siz): tetikler, durum aboneliği, pencereler ve durum satırı.
   CloudContext.tsx yalnız bunları React'e ve native modüllere bağlar. */
import { t } from "@spor-defteri/core/i18n";
import type { State } from "@spor-defteri/core/schema";
import type { EngineStatus, Question, SyncEngine } from "./engine";

export interface AppStateSource {
  addEventListener(type: "change", listener: (next: string) => void): { remove(): void };
}

export function createCloudRuntime(engine: SyncEngine, appState: AppStateSource) {
  let opened = false, wasLive = false;
  let status = engine.status();
  return {
    engine,
    // Dönen işlev dinleyiciyi kaldırır ve koşan işleri bırakır; yeniden bağlanabilir
    attach(): () => void {
      const listener = appState.addEventListener("change", next => {
        // state yüklenmeden eşitleme yok
        if (opened) engine.triggers.appState(next);
      });
      return () => {
        listener.remove();
        opened = false;
        engine.dispose();
      };
    },
    // Her state değişiminde çağrılır: ilki açılış, sonrakiler plan/program değişimi ve antrenman bitişi
    update(ready: boolean, state: State) {
      if (!ready) return;
      const live = !!state.live;
      if (!opened) {
        opened = true;
        engine.triggers.opened();
      } else {
        engine.triggers.stateChanged();
        if (wasLive && !live) engine.triggers.workoutFinished();
      }
      wasLive = live;
    },
    // useSyncExternalStore için: anlık görüntü yalnız motor bildirince değişir
    subscribe(fn: () => void) {
      status = engine.status();
      return engine.subscribe(() => {
        status = engine.status();
        fn();
      });
    },
    getStatus: (): EngineStatus => status,
  };
}
export type CloudRuntime = ReturnType<typeof createCloudRuntime>;

type ShowAlert = (
  title: string,
  message: string,
  buttons: { text: string; style?: "cancel"; onPress: () => void }[],
  onDismiss: () => void,
) => void;

// Geri tuşu ve dışarı dokunma vazgeçme sayılır
export const confirmWith = (show: ShowAlert, title: string) => (q: Question) =>
  new Promise<boolean>(resolve => show(title, q.message, [
    { text: q.cancel, style: "cancel", onPress: () => resolve(false) },
    { text: q.ok, onPress: () => resolve(true) },
  ], () => resolve(false)));

// Notita anahtarı: hazırlık (gerçek dosyaya yazmaz), onay, bağlama. Sorunlar motor durumunda görünür.
export async function bindNotita(engine: SyncEngine, ask: (q: Question) => Promise<boolean>) {
  const prepared = await engine.prepareNotita();
  if (!prepared.ok) return;
  const yes = await ask({
    message: t("cloud.notita_confirm", { n: prepared.count }), ok: t("cloud.notita_bind"), cancel: t("cloud.cancel"),
  });
  if (yes) await engine.confirmNotita();
  else engine.cancelNotita();
}

// apps/web/src/app/cloud.js agoText ile aynı
export function agoText(ts: number, now: number) {
  const m = Math.round((now - ts) / 60000);
  return m < 1 ? t("cloud.ago_now") : m < 60 ? t("cloud.ago_min", { n: m })
    : m < 1440 ? t("cloud.ago_hour", { n: Math.floor(m / 60) }) : t("cloud.ago_day", { n: Math.floor(m / 1440) });
}

export function syncLine(status: EngineStatus, now: number): { text: string; error: boolean } {
  const { busy, drive, device } = status;
  if (busy) return { text: t("cloud.syncing"), error: false };
  if (drive) return { text: drive.message, error: true };
  const text = !device.on ? t("cloud.st_off")
    : !device.last ? t("cloud.never_synced") : t("cloud.last_sync", { ago: agoText(device.last, now) });
  return { text, error: false };
}
