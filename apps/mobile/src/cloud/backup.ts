// Ham Notita yedeği (React'siz; dosya sınıfı dışarıdan). "first" bir kez yazılır, "latest" tek dosyadır,
// "bind" her gerçek bağlamanın öncesidir: her biri yeni numaralı dosya, eskisinin üstüne yazılmaz, silinmez.
import type { BackupKind } from "./engine";

export const BACKUP_FILES = { first: "reptrack-notita-ilk-yedek.json", latest: "reptrack-notita-son-yedek.json" };
export const bindFile = (n: number) => `reptrack-notita-baglama-yedek-${n}.json`;
// expo-file-system File sınıfının kullanılan kısmı
export interface BackupFile {
  exists: boolean;
  create(options?: { overwrite?: boolean }): void;
  write(content: string): void | Promise<void>;
  text(): Promise<string>;
  delete(): void;
}

export function createBackupWriter(open: (name: string) => BackupFile) {
  // keepPartial false: yarım kalan dosya sonraki denemede "var" sayılmasın
  async function put(file: BackupFile, raw: string, keepPartial = false) {
    try {
      file.create({ overwrite: true });
      await file.write(raw);
      if (await file.text() !== raw) throw new Error("backup-verify");
    } catch (e) {
      if (!keepPartial) try { file.delete(); } catch {}
      throw e;
    }
  }
  return async (raw: string, kind: BackupKind): Promise<void> => {
    if (kind === "bind") {
      let n = 1, file = open(bindFile(n));
      for (; file.exists; file = open(bindFile(++n))) if (await file.text() === raw) return;
      return put(file, raw);
    }
    const file = open(BACKUP_FILES[kind]);
    if (kind === "latest") return put(file, raw, true);
    // ilk yedek korunur: farklı bir ham içerik dönüşümlü dosyaya gider
    if (!file.exists) return put(file, raw);
    if (await file.text() !== raw) return put(open(BACKUP_FILES.latest), raw, true);
  };
}
