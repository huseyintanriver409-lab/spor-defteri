// Cihaza özel eşitleme durumu (MMKV "sporDefteri.sync"). State'e yazılmaz, eşitlenmez; token tutulmaz.
import type { GoogleAccount } from "./googleAuth";

export const SYNC_KEY = "sporDefteri.sync";
export interface NotitaDevice {
  on: boolean; last: number; pendingOff: boolean; backedUp: boolean;
  // bağlandı ama henüz yazılmadı: ilk yazımın yedeği kalıcı olur
  preBind?: boolean;
  // son eşitlemede görülen not tarihleri (core/notita.ts seen)
  dates?: Record<string, string>;
}
export interface SyncDevice {
  on: boolean; last: number; account: GoogleAccount | null; calLast: number; notita: NotitaDevice;
}
export interface DeviceStorage { get(key: string): string | null; set(key: string, value: string): void }

export const emptyNotita = (): NotitaDevice => ({ on: false, last: 0, pendingOff: false, backedUp: false });
export const emptyDevice = (): SyncDevice => ({ on: false, last: 0, account: null, calLast: 0, notita: emptyNotita() });

export function loadDevice(storage: DeviceStorage): SyncDevice {
  const d = emptyDevice();
  try {
    const raw = JSON.parse(storage.get(SYNC_KEY) || "{}");
    return { ...d, ...raw, notita: { ...d.notita, ...raw?.notita } };
  } catch { return d; }
}

export const saveDevice = (storage: DeviceStorage, device: SyncDevice) =>
  storage.set(SYNC_KEY, JSON.stringify(device));
