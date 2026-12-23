import { describe, expect, it, vi } from "vitest";
import { t } from "@spor-defteri/core/i18n";
import { DEFAULTS } from "@spor-defteri/core/schema";
import { BACKUP_FILES, bindFile, createBackupWriter } from "../apps/mobile/src/cloud/backup.ts";
import { emptyDevice } from "../apps/mobile/src/cloud/device.ts";
import { agoText, bindNotita, confirmWith, createCloudRuntime, syncLine } from "../apps/mobile/src/cloud/runtime.ts";

function fakeEngine() {
  const listeners = new Set<() => void>();
  let busy = false;
  const engine = {
    status: () => ({ device: emptyDevice(), busy, drive: null, notita: null, calendar: null, calendarTarget: null, received: 0 }),
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    emit(next: boolean) { busy = next; listeners.forEach(fn => fn()); },
    triggers: { opened: vi.fn(), appState: vi.fn(), stateChanged: vi.fn(), workoutFinished: vi.fn() },
    dispose: vi.fn(() => listeners.clear()),
  };
  return engine;
}
function appState() {
  const listeners = new Set<(next: string) => void>();
  return {
    listeners,
    addEventListener(_: "change", fn: (next: string) => void) {
      listeners.add(fn);
      return { remove: () => { listeners.delete(fn); } };
    },
    emit: (next: string) => listeners.forEach(fn => fn(next)),
  };
}

describe("uygulama bağlantısı", () => {
  it("yüklenmeden tetik yok; bir kez açılır, antrenman bitişi ve plan değişimi bildirilir", () => {
    const engine = fakeEngine(), app = appState();
    const runtime = createCloudRuntime(engine as any, app);
    runtime.attach();
    const state = DEFAULTS();
    app.emit("active");
    runtime.update(false, state);
    expect(engine.triggers.appState).not.toHaveBeenCalled();
    expect(engine.triggers.opened).not.toHaveBeenCalled();
    runtime.update(true, state);
    runtime.update(true, { ...state, live: { date: "2026-12-23" } as any });
    expect(engine.triggers.workoutFinished).not.toHaveBeenCalled();
    runtime.update(true, state);
    expect(engine.triggers.opened).toHaveBeenCalledTimes(1);
    expect(engine.triggers.stateChanged).toHaveBeenCalledTimes(2);
    expect(engine.triggers.workoutFinished).toHaveBeenCalledTimes(1);
    app.emit("background");
    expect(engine.triggers.appState).toHaveBeenCalledWith("background");
  });

  it("yeniden bağlanınca (StrictMode) tek dinleyici kalır ve açılış yeniden istenir", () => {
    const engine = fakeEngine(), app = appState();
    const runtime = createCloudRuntime(engine as any, app);
    const state = DEFAULTS();
    const detach = runtime.attach();
    runtime.update(true, state);
    detach();
    expect(app.listeners.size).toBe(0);
    expect(engine.dispose).toHaveBeenCalledTimes(1);
    runtime.attach();
    runtime.update(true, state);
    expect(app.listeners.size).toBe(1);
    expect(engine.triggers.opened).toHaveBeenCalledTimes(2);
  });

  it("durum anlık görüntüsü yalnız motor bildirince değişir", () => {
    const engine = fakeEngine();
    const runtime = createCloudRuntime(engine as any, appState());
    const fn = vi.fn();
    const off = runtime.subscribe(fn);
    const first = runtime.getStatus();
    expect(runtime.getStatus()).toBe(first);
    engine.emit(true);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(runtime.getStatus()).toMatchObject({ busy: true });
    off();
  });
});

describe("pencereler", () => {
  const question = { message: "m", ok: "evet", cancel: "hayır" };
  const answer = (pick: (buttons: { onPress(): void }[], dismiss: () => void) => void) =>
    confirmWith((_title, _message, buttons, dismiss) => pick(buttons, dismiss), "x")(question);

  it("kapatma ve Vazgeç false, onay true", async () => {
    expect(await answer((_, dismiss) => dismiss())).toBe(false);
    expect(await answer(buttons => buttons[0].onPress())).toBe(false);
    expect(await answer(buttons => buttons[1].onPress())).toBe(true);
  });

  it("Notita yalnız onayla bağlanır; kapatma vazgeçmedir", async () => {
    const engine = {
      prepareNotita: vi.fn(async () => ({ ok: true, count: 3 })),
      confirmNotita: vi.fn(async () => true), cancelNotita: vi.fn(),
    };
    const asked: string[] = [];
    await bindNotita(engine as any, async q => { asked.push(q.message); return false; });
    expect(asked).toEqual([t("cloud.notita_confirm", { n: 3 })]);
    expect(engine.confirmNotita).not.toHaveBeenCalled();
    expect(engine.cancelNotita).toHaveBeenCalledTimes(1);
    await bindNotita(engine as any, async () => true);
    expect(engine.confirmNotita).toHaveBeenCalledTimes(1);
    engine.prepareNotita.mockResolvedValueOnce({ ok: false } as any);
    const ask = vi.fn(async () => true);
    await bindNotita(engine as any, ask);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("durum satırı", () => {
  const status = (change: object) => ({ device: emptyDevice(), busy: false, drive: null, ...change }) as any;
  it("sürüyor, hata, bağlı değil ve son eşitleme", () => {
    const now = 100 * 86400e3;
    expect(syncLine(status({ busy: true }), now)).toEqual({ text: t("cloud.syncing"), error: false });
    expect(syncLine(status({ drive: { code: "offline", message: "x" } }), now)).toEqual({ text: "x", error: true });
    expect(syncLine(status({}), now).text).toBe(t("cloud.st_off"));
    expect(syncLine(status({ device: { ...emptyDevice(), on: true } }), now).text).toBe(t("cloud.never_synced"));
    expect(syncLine(status({ device: { ...emptyDevice(), on: true, last: now - 5 * 60e3 } }), now).text)
      .toBe(t("cloud.last_sync", { ago: t("cloud.ago_min", { n: 5 }) }));
    expect([0, 3 * 3600e3, 2 * 86400e3].map(d => agoText(now - d, now)))
      .toEqual([t("cloud.ago_now"), t("cloud.ago_hour", { n: 3 }), t("cloud.ago_day", { n: 2 })]);
  });
});

describe("Notita yedek dosyaları", () => {
  function disk() {
    const files = new Map<string, string>();
    const broken = { write: false };
    const writer = createBackupWriter(name => ({
      get exists() { return files.has(name); },
      create: () => { files.set(name, ""); },
      write: async (raw: string) => {
        if (broken.write) { files.set(name, raw.slice(0, 1)); return; }
        files.set(name, raw);
      },
      text: async () => files.get(name)!,
      delete: () => { files.delete(name); },
    }));
    return { files, broken, writer };
  }

  it("ilk yedeğin üstüne yazılmaz; yeni içerik tek son yedek dosyasına gider", async () => {
    const { files, writer } = disk();
    await writer("bir", "first");
    await writer("bir", "first");
    expect([...files]).toEqual([[BACKUP_FILES.first, "bir"]]);
    await writer("iki", "first");
    await writer("üç", "latest");
    expect([...files]).toEqual([[BACKUP_FILES.first, "bir"], [BACKUP_FILES.latest, "üç"]]);
  });

  it("bağlama yedekleri üstüne yazılmaz ve silinmez, aynı içerik yinelenmez", async () => {
    const { files, broken, writer } = disk();
    await writer("bir", "bind");
    await writer("bir", "bind");
    await writer("iki", "bind");
    await writer("üç", "latest");
    expect(files.get(bindFile(1))).toBe("bir");
    expect(files.get(bindFile(2))).toBe("iki");
    for (let i = 3; i <= 25; i++) await writer("içerik " + i, "bind");
    const before = [...files];
    expect(before).toHaveLength(26);
    expect(files.get(bindFile(20))).toBe("içerik 20");
    expect(files.get(bindFile(25))).toBe("içerik 25");
    // başarısız yazım eskileri silmez, yarım yenisini bırakmaz
    broken.write = true;
    await expect(writer("ham", "bind")).rejects.toThrow("backup-verify");
    expect([...files]).toEqual(before);
  });

  it("geri okuma tutmazsa reddeder ve yarım ilk yedeği bırakmaz", async () => {
    const { files, broken, writer } = disk();
    broken.write = true;
    await expect(writer("ham", "first")).rejects.toThrow("backup-verify");
    expect(files.size).toBe(0);
    await expect(writer("ham", "latest")).rejects.toThrow("backup-verify");
  });
});
