import { describe, expect, it } from "vitest";
import { dayEventId } from "@spor-defteri/core/calendar";
import { t } from "@spor-defteri/core/i18n";
import { DEFAULTS, stampChanges, takeSnapshot, type State } from "@spor-defteri/core/schema";
import { toPayload } from "@spor-defteri/core/sync";
import { createSyncEngine, type StoreBridge } from "../apps/mobile/src/cloud/engine.ts";
import { SYNC_KEY } from "../apps/mobile/src/cloud/device.ts";
import { CAL_SCOPE, DRIVE_SCOPE, GoogleAuthError, TASKS_SCOPE } from "../apps/mobile/src/cloud/googleAuth.ts";
import { loadAppState, STORAGE_KEY } from "@spor-defteri/core/storage";
import { bindFile, createBackupWriter } from "../apps/mobile/src/cloud/backup.ts";
import { createStatePersistence } from "../apps/mobile/src/store/persistence.ts";

const NOW = +new Date(2026, 11, 23, 12); // Çarşamba
const today = "2026-12-23", sd = "spor-defteri.json", nj = "notita.json", trial = "reptrack-notita-deneme.json";
const notita = () => ({ app: "notita", schema: 5, rev: 1, writtenBy: "user", notes: [] as any[],
  deleted: [] as any[], groups: [], routines: [], checks: [], kinds: [] });

function local(): State {
  const state = DEFAULTS();
  state.deviceId = "phone";
  state.programs = [{ id: "a", name: "A", items: [{ ex: "Bench Press", sets: 3, reps: "8" }] }];
  state.plan = { ...state.plan, days: { WE: { prog: "a" } } };
  return state;
}

// Bellekte Google: appDataFolder, Takvim
function google() {
  const files = new Map<string, { name: string; raw: string; version: number }>();
  const events = new Map<string, any>();
  const log: string[] = [];
  const net = {
    files, events, log, ids: 0,
    offline: false, unauthorized: 0,
    fail: null as null | ((key: string) => number | undefined),
    hook: null as null | ((key: string) => unknown),
    put(name: string, value: unknown) { files.set("f" + ++net.ids, { name, raw: JSON.stringify(value), version: 1 }); },
    file: (name: string) => [...files.values()].find(f => f.name === name),
    get: (name: string) => JSON.parse(net.file(name)!.raw),
    writes: () => log.filter(l => !l.startsWith("GET")),
  };
  const fetchFn: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input)), method = init.method ?? "GET";
    const id = decodeURIComponent(url.pathname.split("/").pop()!);
    const calendar = url.pathname.startsWith("/calendar/");
    const tasks = url.host === "tasks.googleapis.com";
    const q = url.searchParams.get("q");
    const target = tasks ? "tasks " + url.pathname : q ? "list " + q.split("'")[1] : files.get(id)?.name ?? (calendar ? "cal " + id : id);
    const key = `${method} ${target}${url.searchParams.get("alt") ? " media" : ""}`;
    log.push(key);
    await net.hook?.(key);
    if (net.offline) throw new TypeError("Network request failed");
    if (net.unauthorized > 0) { net.unauthorized--; return new Response(null, { status: 401 }); }
    const status = net.fail?.(key);
    if (status) return new Response("{}", { status });
    if (tasks) {
      if (url.pathname.endsWith("/users/@me/lists")) return Response.json({ id: "LIST" });
      if (method === "GET") return Response.json({ items: [] });
      return Response.json({ id: "t" + ++net.ids, ...JSON.parse(String(init.body ?? "{}")) });
    }
    if (calendar) {
      if (url.pathname.endsWith("/calendars")) return Response.json({ id: "CAL" });
      if (url.pathname.endsWith("/events") && method === "GET") return Response.json({ items: [...events.values()] });
      const body = init.body ? JSON.parse(String(init.body)) : null;
      if (method === "PUT" || method === "POST") { events.set(body.id, body); return Response.json(body); }
      if (method === "DELETE") { events.delete(id); return new Response(null, { status: 204 }); }
      return events.has(id) ? Response.json(events.get(id)) : new Response(null, { status: 404 });
    }
    if (q) {
      const name = q.split("'")[1];
      return Response.json({ files: [...files].filter(([, f]) => f.name === name)
        .map(([id, f]) => ({ id, name, version: String(f.version), modifiedTime: "m" + f.version })) });
    }
    if (method === "POST") {
      const parts = String(init.body).split("\r\n");
      const meta = JSON.parse(parts[3]), newId = "f" + ++net.ids;
      files.set(newId, { name: meta.name, raw: parts[7], version: 1 });
      return Response.json({ id: newId });
    }
    const file = files.get(id);
    if (!file) return new Response(null, { status: 404 });
    if (method === "DELETE") { files.delete(id); return new Response(null, { status: 204 }); }
    if (method === "PATCH") { file.raw = String(init.body); file.version++; return Response.json({ id }); }
    return new Response(file.raw);
  };
  return { ...net, net, fetchFn };
}

type Over = {
  backup?: (raw: string, kind: any) => Promise<void>;
  // yeniden açılış testi: aynı Google, aynı cihaz deposu, gerçek kayıt zinciri
  g?: ReturnType<typeof google>; kv?: Map<string, string>; store?: StoreBridge;
};
function harness(start: State = local(), over: Over = {}) {
  const g = over.g ?? google();
  let state = start, snapshot = takeSnapshot(state), epoch = 0, saved = JSON.stringify(state);
  // kayıt damgaları gerçek saat gibi hep ileri gider
  let clock = NOW;
  const broken = { commit: false };
  const order: string[] = [];
  const bridge = {
    flush: async () => {},
    getState: () => state,
    epoch: () => epoch,
    replace: async (next: State) => { state = next; snapshot = takeSnapshot(next); saved = JSON.stringify(next); },
    commit: async () => {
      if (broken.commit) throw new Error("disk");
      snapshot = stampChanges(state, snapshot, ++clock);
      saved = JSON.stringify(state);
      order.push("commit");
    },
  };
  const account = { id: "u1", email: "a@b.c", name: "A", photo: "" };
  const auth = {
    signedIn: true, account, granted: new Set([DRIVE_SCOPE]), grant: true,
    requests: [] as { scopes: string[]; interactive: boolean }[], cleared: 0, windows: 0, signOuts: 0,
    async signIn() { auth.windows++; auth.signedIn = true; return { ...auth.account }; },
    async token(scopes: string[], interactive: boolean) {
      auth.requests.push({ scopes, interactive });
      if (!auth.signedIn) {
        if (!interactive) throw new GoogleAuthError("signin");
        auth.windows++; auth.signedIn = true;
      }
      const missing = scopes.filter(s => !auth.granted.has(s));
      if (missing.length) {
        if (!interactive || !auth.grant) throw new GoogleAuthError("scope");
        auth.windows++; missing.forEach(s => auth.granted.add(s));
      }
      return { token: "tok" + auth.cleared, account: { ...auth.account } };
    },
    async clearToken() { auth.cleared++; },
    async signOut() { auth.signOuts++; auth.signedIn = false; },
  };
  const kv = over.kv ?? new Map<string, string>();
  const backups: { kind: string; raw: string }[] = [];
  const answers = { yes: true, asked: 0 };
  let timer: (() => void) | null = null;
  const engine = createSyncEngine({
    store: over.store ?? bridge, auth,
    storage: { get: k => kv.get(k) ?? null, set: (k, v) => { kv.set(k, v); } },
    backup: async (raw, kind) => { backups.push({ raw, kind }); order.push("backup"); await over.backup?.(raw, kind); },
    confirm: async () => { answers.asked++; return answers.yes; },
    fetch: g.fetchFn, now: () => NOW, timeZone: () => "Europe/Istanbul",
    timers: { set: fn => (timer = fn), clear: () => { timer = null; } },
  });
  const h = {
    g: g.net, broken, engine, auth, backups, answers, order,
    state: () => state, saved: () => JSON.parse(saved), device: () => JSON.parse(kv.get(SYNC_KEY) ?? "{}"),
    // kullanıcı eylemi: yerinde değiştir, damgala, kaydet (AppStoreContext gibi)
    user(change: (s: State) => void) { change(state); snapshot = stampChanges(state, snapshot, ++clock); saved = JSON.stringify(state); },
    importReplace(next: State) { state = next; snapshot = takeSnapshot(next); epoch++; },
    importMerge(next: State) { state = next; snapshot = takeSnapshot(next); },
    async fire() { const fn = timer; timer = null; fn?.(); await engine.idle(); },
    hasTimer: () => !!timer,
    mainWrites: () => g.net.writes().filter(l => l === "PATCH " + nj),
    // bağlı ve Drive ile eşitlenmiş başlangıç
    async connect() {
      await engine.connect();
      expect(engine.status()).toMatchObject({ drive: null, device: { on: true, last: NOW } });
      g.net.log.length = 0;
    },
    async bind() {
      g.net.put(nj, notita());
      await h.connect();
      expect(await engine.prepareNotita()).toEqual({ ok: true, count: expect.any(Number) });
      expect(await engine.confirmNotita()).toBe(true);
      g.net.log.length = 0;
      order.length = 0;
    },
  };
  return h;
}
const count = (log: string[], key: string) => log.filter(l => l === key).length;
const findFile = (h: ReturnType<typeof harness>, name: string) => [...h.g.files.values()].find(f => f.name === name);
const drive = (h: ReturnType<typeof harness>) => JSON.parse(findFile(h, sd)!.raw);

describe("Drive", () => {
  it("dosya yoksa sormadan oluşturmaz; onayla oluşturur ve Drive başarısızken Takvim çalışmaz", async () => {
    const state = local();
    state.gcal = { ...state.gcal, plan: true };
    const h = harness(state);
    h.answers.yes = false;
    await h.engine.connect();
    expect(h.answers.asked).toBe(1);
    expect(h.g.writes()).toEqual([]);
    expect(h.engine.status()).toMatchObject({ drive: { code: "missing" }, notita: null, calendar: null, device: { last: 0 } });
    expect(h.g.log.some(l => l.includes("cal "))).toBe(false);
    await h.engine.request("open");
    expect(h.answers.asked).toBe(1);
    expect(h.g.writes()).toEqual([]);
    h.answers.yes = true;
    await h.engine.syncNow();
    expect(findFile(h, sd)).toBeDefined();
    expect(h.g.events.size).toBeGreaterThan(0);
    expect(h.device().last).toBe(NOW);
  });

  it("bağlı değilken hiçbir istek yapmaz", async () => {
    const h = harness();
    await h.engine.syncNow();
    await h.engine.setCalendar(true);
    await h.engine.disableNotita();
    expect(h.g.log).toEqual([]);
    expect(h.auth.requests).toEqual([]);
  });

  it("çalışırken gelen istekler tek tekrar koşusunda birleşir", async () => {
    const h = harness();
    await h.connect();
    let extra: Promise<void>[] = [];
    h.g.hook = key => {
      if (!extra.length && key === "GET list " + sd) extra = [h.engine.request("background"), h.engine.syncNow(), h.engine.request("open")];
    };
    await h.engine.request("open");
    await Promise.all(extra);
    expect(count(h.g.log, "GET list " + sd)).toBe(2);
    expect(extra[0]).toBe(extra[2]);
  });

  it("istek sürerken yapılan set, silme ve ayar kaybolmaz; canlı antrenman korunur", async () => {
    const h = harness();
    await h.connect();
    h.user(s => { s.entries.push({ id: "old", date: today, ex: "Deadlift", sets: [{ w: 1, r: 1 }] }); });
    await h.engine.syncNow();
    const remote = drive(h);
    remote.sessions.push({ id: "remote", date: "2026-12-01", start: 1, end: 2, u: NOW });
    h.g.file(sd)!.raw = JSON.stringify(remote);
    let done = false;
    h.g.hook = key => {
      if (done || !key.endsWith("media")) return;
      done = true;
      h.user(s => {
        s.entries = [{ id: "new", date: today, ex: "Back Squat", sets: [{ w: 100, r: 5 }] }];
        s.rest = 123;
        s.live = { date: today } as any;
        s.draft = { ex: "x" } as any;
        s.active = "a" as any;
      });
    };
    await h.engine.syncNow();
    expect(h.state().entries.map(e => e.id)).toEqual(["new"]);
    expect(h.state().sessions.map(e => e.id)).toEqual(["remote"]);
    expect(h.state()).toMatchObject({ rest: 123, live: { date: today }, draft: { ex: "x" }, active: "a", deviceId: "phone" });
    expect(h.engine.status().received).toBe(1);
  });

  it("ilk eşitlemede buluttaki ayarlar kazanır, istek sürerken değişen ayar da (web ile aynı)", async () => {
    const h = harness();
    const remote = local();
    Object.assign(remote, { rest: 200, goal: 5, settingsU: 5, plan: { ...remote.plan, dur: 90 } });
    h.g.put(sd, toPayload(remote));
    h.user(s => { s.goal = 2; });
    h.g.hook = key => { if (key.endsWith("media")) { h.g.hook = null; h.user(s => { s.rest = 45; }); } };
    await h.engine.connect();
    expect(h.state()).toMatchObject({ rest: 200, goal: 5, plan: { dur: 90 } });
    await h.engine.syncNow();
    expect(drive(h)).toMatchObject({ rest: 200, goal: 5, plan: { dur: 90 } });
  });

  it("istek sürerken Değiştir yapılırsa eski sonuç yazılmaz ve koşu yeni state ile baştan başlar", async () => {
    const h = harness();
    await h.connect();
    const remote = drive(h);
    remote.entries.push({ id: "remote", date: today, ex: "Deadlift", sets: [], u: NOW });
    remote.deleted = [];
    h.g.file(sd)!.raw = JSON.stringify(remote);
    const next = local();
    next.entries = [{ id: "replaced", date: today, ex: "Back Squat", sets: [], u: NOW }];
    h.user(s => { s.entries.push({ id: "stale", date: today, ex: "Back Squat", sets: [] }); });
    let once = false;
    h.g.hook = key => { if (!once && key.endsWith("media")) { once = true; h.importReplace(next); } };
    await h.engine.syncNow();
    expect(count(h.g.log, "GET list " + sd)).toBe(2);
    expect(h.state().entries.map(e => e.id).sort()).toEqual(["remote", "replaced"]);
    expect(drive(h).entries.map((e: any) => e.id)).not.toContain("stale");
  });

  it("401'de anahtarı bir kez yeniler; ikinci 401 yeniden giriş durumu olur", async () => {
    const h = harness();
    await h.connect();
    h.g.unauthorized = 1;
    await h.engine.syncNow();
    expect(h.auth.cleared).toBe(1);
    expect(h.engine.status().drive).toBeNull();
    h.g.unauthorized = 2;
    await h.engine.syncNow();
    expect(h.auth.cleared).toBe(2);
    expect(h.engine.status().drive).toEqual({ code: "signin", message: t("cloud.sheet_expired") });
  });

  it("etkileşimsiz ya da canlı antrenmanda pencere açmaz", async () => {
    const h = harness();
    await h.connect();
    const windows = h.auth.windows;
    h.auth.signedIn = false;
    await h.engine.request("foreground");
    expect(h.engine.status().drive?.code).toBe("signin");
    h.user(s => { s.live = { date: today } as any; });
    await h.engine.syncNow();
    expect(h.auth.windows).toBe(windows);
    expect(h.auth.requests.at(-1)!.interactive).toBe(false);
    h.user(s => { s.live = null as any; });
    await h.engine.syncNow();
    expect(h.auth.windows).toBe(windows + 1);
  });

  it("çevrimdışı hata kısa durum olur, ham metin girmez", async () => {
    const h = harness();
    await h.connect();
    h.g.offline = true;
    await h.engine.syncNow();
    expect(h.engine.status().drive).toEqual({ code: "offline", message: t("cloud.offline") });
    h.g.offline = false;
    h.g.file(sd)!.raw = "{gizli";
    await h.engine.syncNow();
    expect(h.engine.status().drive).toEqual({ code: "failed", message: t("cloud.err_sync_file_corrupt") });
  });

  it("farklı Google hesabına eski eşitleme ve Notita durumu taşınmaz", async () => {
    const h = harness();
    await h.bind();
    await h.engine.disconnect();
    expect(h.device().account).toEqual({ id: "u1", email: "", name: "", photo: "" });
    h.auth.account = { id: "u2", email: "z@b.c", name: "Z", photo: "" };
    // yeni hesabın Drive'ı boş
    h.g.files.clear();
    h.answers.yes = false;
    await h.engine.connect();
    expect(h.device()).toMatchObject({ on: true, last: 0, account: { id: "u2" }, notita: { on: false, backedUp: false, pendingOff: false } });
  });

  it("bağlantı kesilince koşan iş artık yazmaz, yerel veri kalır", async () => {
    const h = harness();
    await h.connect();
    h.user(s => { s.entries.push({ id: "mine", date: today, ex: "Deadlift", sets: [] }); });
    let cut: Promise<void> | undefined;
    h.g.hook = key => { if (!cut && key.endsWith("media")) cut = h.engine.disconnect(); };
    await h.engine.syncNow();
    await cut;
    expect(h.g.writes()).toEqual([]);
    expect(h.auth.signOuts).toBe(1);
    expect(h.state().entries).toHaveLength(1);
    expect(h.engine.status()).toMatchObject({ drive: null, device: { on: false, last: NOW } });
  });
});

describe("Notita", () => {
  it("hazırlık gerçek dosyaya yazmaz; vazgeçince iz kalmaz; onayla bağlanır ve ikinci koşu yazmaz", async () => {
    const h = harness();
    h.g.put(nj, notita());
    await h.connect();
    const raw = h.g.file(nj)!.raw, plan = JSON.stringify(h.state().plan), device = JSON.stringify(h.device());
    const prepared = await h.engine.prepareNotita();
    expect(prepared).toEqual({ ok: true, count: 5 });
    expect(h.g.file(nj)!.raw).toBe(raw);
    expect(findFile(h, trial)).toBeUndefined();
    expect(h.mainWrites()).toEqual([]);
    expect(h.backups).toEqual([{ kind: "first", raw }]);
    h.engine.cancelNotita();
    expect(await h.engine.confirmNotita()).toBe(false);
    await h.engine.syncNow();
    expect(h.mainWrites()).toEqual([]);
    expect(JSON.stringify(h.device())).toBe(device);
    expect(JSON.stringify(h.state().plan)).toBe(plan);

    await h.engine.prepareNotita();
    expect(await h.engine.confirmNotita()).toBe(true);
    expect(h.mainWrites()).toHaveLength(1);
    expect(h.g.get(nj).notes).toHaveLength(5);
    expect(h.backups.at(-1)).toEqual({ kind: "bind", raw });
    expect(h.device().notita).toEqual({ on: true, last: NOW, pendingOff: false, backedUp: true,
      dates: expect.objectContaining({ [today]: today }) });
    await h.engine.syncNow();
    expect(h.mainWrites()).toHaveLength(1);
  });

  it("Notita'daki taşıma yalnız plan.moves değiştirir, yazmadan önce kaydedilir ve Drive'a gider", async () => {
    const h = harness();
    await h.bind();
    const file = h.g.file(nj)!, a = JSON.parse(file.raw);
    const note = a.notes.find((n: any) => n.id === "reptrack-" + today);
    Object.assign(note, { date: "2026-12-24", title: "eski", updatedAt: new Date(NOW + 5).toISOString() });
    file.raw = JSON.stringify(a); file.version++;
    const before = h.state().plan;
    h.g.hook = key => { if (key === "PATCH " + nj) h.order.push("patch"); };
    await h.engine.syncNow();
    expect(h.state().plan).toEqual({ ...before, moves: { [today]: { to: "2026-12-24", at: NOW } } });
    expect(h.order.slice(0, 3)).toEqual(["commit", "backup", "patch"]);
    expect(h.backups.at(-1)!.kind).toBe("latest");
    expect(drive(h).plan.moves[today].to).toBe("2026-12-24");
    h.engine.triggers.stateChanged();
    expect(h.hasTimer()).toBe(false);
  });

  it("eski kaydırmalar bir kez budanır, sonraki koşular yazmaz", async () => {
    const h = harness();
    await h.bind();
    h.user(s => { s.plan = { ...s.plan, moves: { "2026-09-02": { to: "2026-09-03", at: 1 } } }; });
    await h.engine.syncNow();
    expect(h.state().plan.moves ?? {}).toEqual({});
    h.g.log.length = 0;
    await h.engine.syncNow();
    expect(h.g.writes()).toEqual([]);
  });

  it("Notita hatası Takvim'i durdurmaz", async () => {
    const h = harness();
    h.auth.granted.add(CAL_SCOPE);
    await h.bind();
    await h.engine.setCalendar(true);
    for (const [id, f] of h.g.files) if (f.name === nj) h.g.files.delete(id);
    h.g.events.clear();
    h.user(s => { s.plan = { ...s.plan, dur: 45 }; });
    await h.engine.syncNow();
    expect(h.engine.status()).toMatchObject({ drive: null, notita: { code: "missing", message: t("cloud.err_notita_missing") }, calendar: null });
    expect(h.g.events.size).toBeGreaterThan(0);
    expect(findFile(h, nj)).toBeUndefined();
  });

  it("kapatma tiksiz notları siler; çevrimdışıysa sonraki koşuda", async () => {
    const h = harness();
    await h.bind();
    h.g.offline = true;
    await h.engine.disableNotita();
    expect(h.device().notita).toMatchObject({ on: false, pendingOff: true });
    h.g.offline = false;
    expect(h.g.get(nj).notes).toHaveLength(5);
    await h.engine.request("open");
    expect(h.g.get(nj).notes).toEqual([]);
    expect(h.device().notita).toMatchObject({ on: false, pendingOff: false });
    h.g.log.length = 0;
    await h.engine.syncNow();
    expect(h.g.log.some(l => l.includes(nj))).toBe(false);
  });

  it("temizlik beklerken yeniden açınca temiz geçiş yapar", async () => {
    const h = harness();
    await h.bind();
    h.g.offline = true;
    await h.engine.disableNotita();
    h.g.offline = false;
    // hazırlığın kendi Drive koşusu temizlik yapmaz, yalnız onay sonrası bağlanır
    expect((await h.engine.prepareNotita()).ok).toBe(true);
    expect(await h.engine.confirmNotita()).toBe(true);
    expect(h.g.get(nj).notes).toHaveLength(5);
    expect(h.device().notita).toMatchObject({ on: true, pendingOff: false });
  });

  it("onaydan hemen sonra kapatılırsa açık kalmaz", async () => {
    const h = harness();
    h.g.put(nj, notita());
    await h.connect();
    await h.engine.prepareNotita();
    const confirmed = h.engine.confirmNotita();
    await h.engine.disableNotita();
    expect(await confirmed).toBe(false);
    expect(h.device().notita).toMatchObject({ on: false, pendingOff: false });
    expect(h.g.get(nj).notes).toEqual([]);
  });

  it("yazma sırasında Değiştir yapılırsa eski plan Notita'ya gitmez", async () => {
    const h = harness();
    await h.bind();
    h.user(s => { s.plan = { ...s.plan, days: { TH: { prog: "a" } } }; });
    const next = local();
    next.settingsU = NOW + 100;
    let once = false;
    h.g.hook = key => { if (!once && key === `GET ${nj} media`) { once = true; h.importReplace(next); } };
    await h.engine.syncNow();
    const dates = h.g.get(nj).notes.map((n: any) => new Date(n.date + "T12:00:00").getDay());
    expect(new Set(dates)).toEqual(new Set([3]));
  });

  it("Notita'dan gelen kaydırma yerelde kaydedilemezse Notita'ya yazılmaz", async () => {
    const h = harness();
    await h.bind();
    const file = h.g.file(nj)!, a = JSON.parse(file.raw);
    Object.assign(a.notes[0], { date: "2026-12-24", updatedAt: new Date(NOW + 5).toISOString() });
    file.raw = JSON.stringify(a); file.version++;
    h.broken.commit = true;
    await h.engine.syncNow();
    expect(h.mainWrites()).toEqual([]);
    expect(h.engine.status().notita).toEqual({ code: "save", message: t("cloud.err_save") });
  });

  it("dosya yoksa bağlanmaz", async () => {
    const h = harness();
    await h.connect();
    expect(await h.engine.prepareNotita()).toEqual({ ok: false, problem: { code: "missing", message: t("cloud.err_notita_missing") } });
    expect(await h.engine.confirmNotita()).toBe(false);
  });
});

describe("Google Takvim", () => {
  it("açınca etkinlik yazar, gereksiz kapsam istemez; kapatınca gelecektekileri siler", async () => {
    const h = harness();
    await h.connect();
    const on = h.engine.setCalendar(true);
    expect(h.engine.status().calendarTarget).toBe(true);
    await on;
    expect(h.state().gcal).toMatchObject({ plan: true, log: true });
    expect(h.engine.status()).toMatchObject({ calendar: null, calendarTarget: null, device: { calLast: NOW } });
    expect(h.auth.requests.flatMap(r => r.scopes)).not.toContain(TASKS_SCOPE);
    expect(h.g.events.get(dayEventId(today)).description).toBe("• Bench Press — 3 × 8\n\nSpor Defteri");
    expect(drive(h).gcal).toMatchObject({ plan: true, id: "CAL" });
    h.g.log.length = 0;
    await h.engine.syncNow();
    expect(h.g.writes()).toEqual([]);
    await h.engine.setCalendar(false);
    expect(h.state().gcal).toMatchObject({ plan: false, log: false, planSig: "" });
    expect(h.g.events.size).toBe(0);
    expect(drive(h).gcal.plan).toBe(false);
  });

  it("silinemeyen etkinlikler sonraki koşuda yeniden denenir", async () => {
    const h = harness();
    await h.connect();
    await h.engine.setCalendar(true);
    const written = h.g.events.size;
    h.g.fail = key => key.startsWith("DELETE cal") ? 500 : undefined;
    await h.engine.setCalendar(false);
    expect(h.g.events.size).toBe(written);
    expect(h.engine.status().calendar).not.toBeNull();
    expect(h.state().gcal.planSig).not.toBe("");
    h.g.fail = null;
    await h.engine.syncNow();
    expect(h.g.events.size).toBe(0);
    expect(h.state().gcal.planSig).toBe("");
  });

  it("izin verilmezse açılmaz", async () => {
    const h = harness();
    await h.connect();
    h.auth.grant = false;
    await h.engine.setCalendar(true);
    expect(h.state().gcal.plan).toBe(false);
    expect(h.engine.status().calendar).toEqual({ code: "scope", message: t("cloud.err_scope_denied", { names: t("cloud.scope_calendar") }) });
  });

  it("görev modunda log açılmaz ve yalnız Görevler izni istenir", async () => {
    const state = local();
    state.gcal = { ...state.gcal, mode: "task" };
    const h = harness(state);
    await h.connect();
    h.auth.requests.length = 0;
    h.g.fail = key => key.includes("lists") ? 500 : undefined;
    await h.engine.setCalendar(true);
    expect(h.state().gcal).toMatchObject({ plan: true, log: false, mode: "task" });
    expect(h.auth.requests.flatMap(r => r.scopes)).not.toContain(CAL_SCOPE);
    expect(h.engine.status().calendar).not.toBeNull();
  });

  it("yarıda kalsa da yazılanların işareti kaydedilir", async () => {
    const state = local();
    state.gcal = { ...state.gcal, log: true };
    state.sessions = [{ id: "s", date: today, start: NOW - 3600_000, end: NOW - 1000 }, { id: "z", date: today, start: NOW - 900, end: NOW - 100 }];
    const h = harness(state);
    h.auth.granted.add(CAL_SCOPE);
    let puts = 0;
    h.g.fail = key => key.startsWith("PUT cal") && ++puts > 1 ? 500 : undefined;
    await h.engine.connect();
    expect(h.saved().sessions.map((s: any) => s.cal ?? 0)).toEqual([1, 0]);
    expect(h.engine.status().calendar).toMatchObject({ code: "failed" });
  });
});

describe("canlı antrenman", () => {
  const liveSet = (s: State) => {
    s.live = { date: today, sessionId: "live" } as any;
    s.entries.push({ id: "e", date: today, ex: "Bench Press", sets: [{ w: 60, r: 8, sid: "live" }] });
  };
  const todayNote = (h: ReturnType<typeof harness>) => h.g.get(nj).notes.find((n: any) => n.id === "reptrack-" + today);

  it("süren antrenmanın setleri günü bitmiş saymaz; bitince tiklenir", async () => {
    const h = harness();
    await h.bind();
    h.user(liveSet);
    await h.engine.request("background");
    expect(todayNote(h).task).toEqual([]);
    h.user(s => { s.live = null as any; s.sessions.push({ id: "s", date: today, prog: "a", start: NOW - 3600_000, end: NOW }); });
    await h.engine.request("workoutEnd");
    expect(todayNote(h).task).toEqual([today]);
  });

  it("o gün bitmiş seans varsa süren ikinci antrenman tiki engellemez", async () => {
    const h = harness();
    await h.bind();
    h.user(s => { liveSet(s); s.sessions.push({ id: "s", date: today, prog: "a", start: NOW - 7200_000, end: NOW - 3600_000 }); });
    await h.engine.syncNow();
    expect(todayNote(h).task).toEqual([today]);
  });

  it("Takvim de süren antrenmanın gününü planda tutar", async () => {
    const h = harness();
    await h.connect();
    await h.engine.setCalendar(true);
    h.user(liveSet);
    await h.engine.syncNow();
    expect(h.state().gcal.dates).toContain(today);
  });

  it("bırakılan motorun sıradaki isteği koşmaz; yeni istek koşar", async () => {
    const h = harness();
    await h.connect();
    const queued = h.engine.request("open");
    h.engine.dispose();
    await queued;
    expect(h.g.log).toEqual([]);
    await h.engine.request("open");
    expect(h.g.log).toContain("GET list " + sd);
  });
});

// Gerçek kayıt zinciri (persistence + loadAppState/saveAppState) ile motor
describe("yedek geri yükleme ile eşitleme yarışı", () => {
  async function real() {
    const g = google();
    const kv = new Map<string, string>([[STORAGE_KEY, JSON.stringify(local())]]);
    const store = createStatePersistence(
      { get: k => kv.get(k) ?? null, set: async (k, v) => { kv.set(k, v); }, remove: k => { kv.delete(k); } },
      DEFAULTS(), () => {});
    await store.load();
    const engine = createSyncEngine({
      store,
      auth: {
        signIn: async () => ({ id: "u1", email: "", name: "", photo: "" }),
        token: async () => ({ token: "t", account: { id: "u1", email: "", name: "", photo: "" } }),
        clearToken: async () => {}, signOut: async () => {},
      },
      storage: { get: k => kv.get(k) ?? null, set: (k, v) => { kv.set(k, v); } },
      backup: async () => {}, confirm: async () => true,
      fetch: g.fetchFn, now: () => NOW, timeZone: () => "Europe/Istanbul",
    });
    await engine.connect();
    expect(engine.status().drive).toBeNull();
    g.net.log.length = 0;
    return {
      g: g.net, engine, store,
      stored: async () => (await loadAppState({ get: k => kv.get(k) ?? null, set: () => {}, remove: () => {} })).state,
      drive: () => g.net.get(sd),
      user: async (change: (s: State) => void) => { change(store.getState()); await store.commit(); },
    };
  }
  const entry = (id: string) => ({ id, date: today, ex: "Deadlift", sets: [{ w: 1, r: 1 }] });
  const backup = (id: string) => {
    const state = local();
    state.entries = [{ ...entry(id), u: NOW }];
    return JSON.stringify(state);
  };
  const ids = (s: { entries: any[] }) => s.entries.map(e => e.id).sort();

  it("istek sürerken Değiştir: eski veri buluta ve diske gitmez, koşu yeni state ile tekrarlar", async () => {
    const h = await real();
    await h.user(s => { s.entries.push(entry("old")); });
    let once = false;
    h.g.hook = key => {
      if (once || !key.endsWith("media")) return;
      once = true;
      expect(h.store.importBackup(backup("new"), "replace").ok).toBe(true);
    };
    await h.engine.syncNow();
    expect(h.store.epoch()).toBe(1);
    expect(h.engine.status().drive).toBeNull();
    expect(count(h.g.log, "GET list " + sd)).toBe(2);
    expect(ids(h.drive())).toEqual(["new"]);
    expect(ids(await h.stored())).toEqual(["new"]);
  });

  it("istek sürerken Birleştir: içe alınan ve buluttan gelen kayıt birlikte kalır", async () => {
    const h = await real();
    const remote = h.drive();
    remote.entries.push({ ...entry("remote"), u: NOW });
    h.g.file(sd)!.raw = JSON.stringify(remote);
    let once = false;
    h.g.hook = key => {
      if (once || !key.endsWith("media")) return;
      once = true;
      h.store.importBackup(backup("imported"), "merge");
    };
    await h.engine.syncNow();
    await h.engine.syncNow();
    expect(h.store.epoch()).toBe(0);
    expect(ids(h.store.getState())).toEqual(["imported", "remote"]);
    expect(ids(await h.stored())).toEqual(["imported", "remote"]);
    expect(ids(h.drive())).toEqual(["imported", "remote"]);
  });

  it("Takvim yazarken Birleştir: takvim kimliği ve oturum işareti yeni state'e taşınır", async () => {
    const h = await real();
    await h.user(s => { s.sessions.push({ id: "s", date: today, prog: "a", start: NOW - 3600_000, end: NOW - 1000 }); });
    let once = false;
    h.g.hook = key => {
      if (once || !key.startsWith("PUT cal")) return;
      once = true;
      // içe alınan yedeğin ayarları daha yeni: gcal nesnesi de değişir
      const next = local();
      next.gcal = { ...next.gcal, plan: true, log: true };
      next.settingsU = Date.now() + 1000;
      h.store.importBackup(JSON.stringify(next), "merge");
    };
    await h.engine.setCalendar(true);
    expect(h.store.getState().gcal.id).toBe("CAL");
    expect(h.store.getState().sessions[0].cal).toBe(1);
    expect((await h.stored()).gcal.id).toBe("CAL");
    expect(count(h.g.log, "POST cal calendars")).toBe(1);
    h.g.log.length = 0;
    await h.engine.syncNow();
    expect(count(h.g.log, "POST cal calendars")).toBe(0);
  });
});

describe("denetim: ilk eşitlemede nesne tipli ayarlar", () => {
  const cloud = () => {
    const remote = local();
    Object.assign(remote, {
      settingsU: 5,
      plan: { ...remote.plan, days: { WE: { prog: "a" }, FR: { prog: "a" } } },
      gcal: { ...remote.gcal, plan: true, log: true, id: "CAL", dated: 1 },
      prefs: { ...remote.prefs, haptics: false },
      profile: { ...remote.profile, sex: "f", bw: "80" },
    });
    return remote;
  };
  const changes: [string, (s: State) => void][] = [
    ["plan", s => { s.plan = { ...s.plan, remind: 45 }; }],
    ["gcal", s => { s.gcal = { ...s.gcal, mode: "task" }; }],
    ["prefs", s => { s.prefs = { ...s.prefs, wake: false }; }],
    ["profile", s => { s.profile = { ...s.profile, age: "30" }; }],
  ];
  it.each(changes)("istek sürerken %s alt alanı değişse de bulutun nesnesi kalır; kayıt korunur", async (key, change) => {
    const fresh = DEFAULTS();
    fresh.deviceId = "new";
    const h = harness(fresh);
    h.auth.granted.add(CAL_SCOPE);
    h.g.put(sd, toPayload(cloud()));
    h.g.hook = k => {
      if (!k.endsWith("media")) return;
      h.g.hook = null;
      h.user(s => { change(s); s.entries.push({ id: "during", date: today, ex: "Deadlift", sets: [] }); });
    };
    await h.engine.connect();
    await h.engine.syncNow();
    const expected = cloud();
    expect(h.state().plan.days).toEqual(expected.plan.days);
    expect(drive(h).plan.days).toEqual(expected.plan.days);
    expect(drive(h).gcal).toMatchObject({ plan: true, id: "CAL" });
    expect(h.state().prefs.haptics).toBe(false);
    expect(drive(h).profile.bw).toBe("80");
    expect(h.state()[key]).not.toMatchObject(key === "plan" ? { remind: 45 } : key === "gcal" ? { mode: "task" }
      : key === "prefs" ? { wake: false } : { age: "30" });
    expect(drive(h).entries.map((e: any) => e.id)).toEqual(["during"]);
    expect(h.g.events.size).toBeGreaterThan(0);
  });
});

describe("denetim: takvim yazımı sürerken Değiştir", () => {
  const posts = (h: ReturnType<typeof harness>, key = "POST cal calendars") => count(h.g.log, key);
  async function replaceDuring(match: (k: string) => boolean, next: State, start = local()) {
    const h = harness(start);
    h.auth.granted.add(CAL_SCOPE).add(TASKS_SCOPE);
    await h.connect();
    let once = false;
    h.g.hook = k => { if (!once && match(k)) { once = true; h.importReplace(next); } };
    await h.engine.setCalendar(true);
    h.g.hook = null;
    expect(once).toBe(true);
    return h;
  }
  const backup = (settingsU: number, gcal: object = {}) => {
    const next = local();
    next.settingsU = settingsU;
    next.gcal = { ...next.gcal, ...gcal };
    return next;
  };

  it.each(["POST cal calendars", "PUT cal "])("yeni takvim kimliği yeni state'e taşınır (%s)", async at => {
    const h = await replaceDuring(k => k.startsWith(at), backup(NOW + 100, { plan: true, log: true }));
    await h.engine.syncNow();
    expect(posts(h)).toBe(1);
    expect(h.state().gcal.id).toBe("CAL");
    expect(drive(h).gcal.id).toBe("CAL");
  });

  it("bulut ayarları eski yedeği ezse de ikinci takvim açılmaz", async () => {
    const start = local();
    start.settingsU = NOW - 1000;
    const h = await replaceDuring(k => k === "POST cal calendars", backup(10), start);
    await h.engine.syncNow();
    await h.engine.setCalendar(true);
    expect(posts(h)).toBe(1);
    expect(h.state().gcal.id).toBe("CAL");
    expect(drive(h).gcal.id).toBe("CAL");
  });

  it("yeni state'te kimlik varsa ezilmez", async () => {
    const h = await replaceDuring(k => k === "POST cal calendars", backup(NOW + 100, { plan: true, id: "OTHER" }));
    expect(h.state().gcal.id).toBe("OTHER");
  });

  it("yeni görev listesi kimliği taşınır", async () => {
    const start = local();
    start.gcal = { ...start.gcal, mode: "task" };
    const h = await replaceDuring(k => k.startsWith("POST tasks") && k.endsWith("/tasks"),
      backup(NOW + 100, { plan: true, mode: "task" }), start);
    await h.engine.syncNow();
    expect(h.g.log.filter(l => l.startsWith("POST tasks") && l.endsWith("/lists"))).toHaveLength(1);
    expect(h.state().gcal.taskList).toBe("LIST");
  });
});

describe("denetim: kesme ve geri yükleme küçük yarışları", () => {
  async function connected() {
    const h = harness();
    h.auth.granted.add(CAL_SCOPE);
    await h.connect();
    return h;
  }
  const posts = (h: ReturnType<typeof harness>) => count(h.g.log, "POST cal calendars");
  const restored = () => {
    const next = local();
    next.settingsU = 10;
    return next;
  };

  it("kuyruktaki takvim kapatma kesmeyle düşmez; silme yeniden bağlanınca tamamlanır", async () => {
    const h = await connected();
    await h.engine.setCalendar(true);
    const events = h.g.events.size;
    const off = h.engine.setCalendar(false);
    const cut = h.engine.disconnect();
    await Promise.all([off, cut]);
    expect(h.state().gcal).toMatchObject({ plan: false, log: false });
    expect(h.saved().gcal).toMatchObject({ plan: false, log: false });
    expect(h.g.events.size).toBe(events);
    await h.engine.connect();
    expect(h.state().gcal.plan).toBe(false);
    expect(h.g.events.size).toBe(0);
  });

  it("koşu sürerken sıraya giren kapatma da düşmez", async () => {
    const h = await connected();
    await h.engine.setCalendar(true);
    let done: Promise<unknown> | undefined;
    h.g.hook = k => {
      if (!done && k === "GET list " + sd) done = Promise.all([h.engine.setCalendar(false), h.engine.disconnect()]);
    };
    await h.engine.syncNow();
    await done;
    h.g.hook = null;
    expect(h.saved().gcal).toMatchObject({ plan: false, log: false });
    await h.engine.connect();
    expect(h.g.events.size).toBe(0);
  });

  it("bekleyen takvim açma kesmeyle iptal kalır", async () => {
    const h = await connected();
    const on = h.engine.setCalendar(true);
    await Promise.all([on, h.engine.disconnect()]);
    await h.engine.connect();
    expect(h.state().gcal.plan).toBeFalsy();
    expect(posts(h)).toBe(0);
  });

  async function replaceOnSecondDrive() {
    const h = await connected();
    let created = false, done = false;
    h.g.hook = k => {
      if (k === "POST cal calendars") created = true;
      if (created && !done && k === "GET " + sd + " media") { done = true; h.importReplace(restored()); }
    };
    await h.engine.setCalendar(true);
    h.g.hook = null;
    expect(done).toBe(true);
    return h;
  }

  it("takvim yazıldıktan sonraki Drive adımında Değiştir: kimlik kalır, ikinci takvim açılmaz", async () => {
    const h = await replaceOnSecondDrive();
    expect(h.state().gcal.id).toBe("CAL");
    expect(drive(h).gcal.id).toBe("CAL");
    await h.engine.setCalendar(true);
    expect(posts(h)).toBe(1);
  });

  it("saklanan takvim kimliği başka hesaba taşınmaz", async () => {
    const h = await replaceOnSecondDrive();
    await h.engine.disconnect();
    h.auth.account = { id: "u2", email: "z@b.c", name: "Z", photo: "" };
    h.g.files.clear();
    h.importReplace(restored());
    await h.engine.connect();
    expect(h.state().gcal.id).toBeFalsy();
  });

  it.each(["importReplace", "importMerge"] as const)("takvim yazarken %s ve kesme: kimlik kalır", async how => {
    const h = await connected();
    let cut: Promise<void> | undefined;
    h.g.hook = k => {
      if (cut || !k.startsWith("PUT cal ")) return;
      h[how](restored());
      cut = h.engine.disconnect();
    };
    await h.engine.setCalendar(true);
    await cut;
    h.g.hook = null;
    expect(h.state().gcal.id).toBe("CAL");
    await h.engine.connect();
    await h.engine.setCalendar(true);
    expect(posts(h)).toBe(1);
  });
});

describe("denetim: bozuk yapıdaki Drive dosyası", () => {
  it.each([123, "x", [], {}, null, { plan: 5 }])("%j: hata verir, yereli sıfırlamaz, yazmaz", async value => {
    const state = local();
    state.rest = 61;
    const h = harness(state);
    h.g.put(sd, value);
    await h.engine.connect();
    expect(h.engine.status().drive).toEqual({ code: "failed", message: t("cloud.err_sync_file_corrupt") });
    expect(h.g.writes()).toEqual([]);
    expect(h.state()).toMatchObject({ rest: 61, plan: { days: { WE: { prog: "a" } } } });
    expect(h.device().last).toBe(0);
  });

  it("sürüm alanı olmayan eski dosya kabul edilir", async () => {
    const h = harness();
    h.g.put(sd, { entries: [{ id: "old", date: today, ex: "Deadlift", sets: [] }], rest: 120 });
    await h.engine.connect();
    expect(h.engine.status().drive).toBeNull();
    expect(h.state().entries.map(e => e.id)).toEqual(["old"]);
  });
});

describe("denetim: yeniden bağlanma", () => {
  // buluttaki ayar damgalı: ilk eşitleme kuralı uygulanırsa bulut kazanır
  const seed = (h: ReturnType<typeof harness>) => h.g.put(sd, toPayload({ ...local(), settingsU: 5 }));
  it("aynı hesapta bağlantısızken yapılan ayar bulutla ezilmez", async () => {
    const h = harness();
    seed(h);
    await h.connect();
    await h.engine.disconnect();
    h.user(s => { s.rest = 61; });
    await h.engine.connect();
    expect(h.state().rest).toBe(61);
    expect(drive(h).rest).toBe(61);
  });

  it("farklı hesapta ilk eşitleme kuralı sürer", async () => {
    const h = harness();
    seed(h);
    await h.connect();
    await h.engine.disconnect();
    h.user(s => { s.rest = 61; });
    h.auth.account = { id: "u2", email: "z@b.c", name: "Z", photo: "" };
    await h.engine.connect();
    expect(h.state().rest).toBe(90);
  });

  it("takvim kapatılırken kesilen bağlantı: yeniden bağlanınca silme tamamlanır", async () => {
    const h = harness();
    h.auth.granted.add(CAL_SCOPE);
    await h.connect();
    await h.engine.setCalendar(true);
    expect(h.g.events.size).toBeGreaterThan(1);
    let cut: Promise<void> | undefined;
    h.g.hook = k => { if (!cut && k.startsWith("DELETE cal")) cut = h.engine.disconnect(); };
    await h.engine.setCalendar(false);
    await cut;
    h.g.hook = null;
    await h.engine.connect();
    expect(h.state().gcal.plan).toBe(false);
    expect(h.g.events.size).toBe(0);
  });

  it("Drive başarısızsa bekleyen Notita temizliği çalışmaz", async () => {
    const h = harness();
    await h.bind();
    h.g.offline = true;
    await h.engine.disableNotita();
    await h.engine.disconnect();
    h.g.offline = false;
    h.g.log.length = 0;
    h.g.fail = k => k.startsWith("GET list " + sd) ? 500 : undefined;
    await h.engine.connect();
    expect(h.g.log.some(l => l.includes(nj))).toBe(false);
    h.g.fail = null;
    await h.engine.syncNow();
    expect(h.g.get(nj).notes).toEqual([]);
  });
});

describe("denetim: anahtar değişikliği aynı koşuda Drive'a gider", () => {
  it("takvim adımı bir şey yazmasa da; değişiklik yoksa yazmaz", async () => {
    const state = local();
    state.gcal = { ...state.gcal, plan: true };
    const h = harness(state);
    h.auth.grant = false;
    await h.engine.connect();
    expect(drive(h).gcal).toMatchObject({ plan: true, planSig: "" });
    await h.engine.setCalendar(false);
    expect(drive(h).gcal.plan).toBe(false);
    h.g.log.length = 0;
    await h.engine.setCalendar(false);
    await h.engine.syncNow();
    expect(h.g.writes()).toEqual([]);
  });
});

describe("denetim: bağlama öncesi yedek", () => {
  function disk() {
    const files = new Map<string, string>();
    const writer = createBackupWriter(name => ({
      get exists() { return files.has(name); },
      create: () => { files.set(name, ""); },
      write: (raw: string) => { files.set(name, raw); },
      text: async () => files.get(name)!,
      delete: () => { files.delete(name); },
    }));
    return { files, writer };
  }
  const edit = (h: ReturnType<typeof harness>, title: string) => {
    const file = h.g.file(nj)!, a = JSON.parse(file.raw);
    a.groups = [{ id: "g", title, createdAt: "2026-12-01T00:00:00Z" }];
    file.raw = JSON.stringify(a); file.version++;
    return file.raw;
  };
  async function bindNow(h: ReturnType<typeof harness>) {
    expect((await h.engine.prepareNotita()).ok).toBe(true);
    expect(await h.engine.confirmNotita()).toBe(true);
  }
  const later = async (h: ReturnType<typeof harness>) => {
    for (const day of ["TH", "SA"]) {
      h.user(s => { s.plan = { ...s.plan, days: { [day]: { prog: "a" } } }; });
      await h.engine.syncNow();
    }
  };

  it("vazgeçilen hazırlık ve hesap değişimi sonrası her bağlamanın öncesi kalır", async () => {
    const d = disk();
    const h = harness(local(), { backup: d.writer });
    h.g.put(nj, notita());
    await h.connect();
    await h.engine.prepareNotita();
    h.engine.cancelNotita();
    const before1 = edit(h, "bir");
    await bindNow(h);
    await later(h);
    await h.engine.disconnect();
    h.auth.account = { id: "u2", email: "z@b.c", name: "Z", photo: "" };
    h.g.files.clear();
    h.g.put(nj, notita());
    const before2 = edit(h, "iki");
    await h.engine.connect();
    await bindNow(h);
    await later(h);
    expect([...d.files.values()]).toEqual(expect.arrayContaining([before1, before2]));
    expect([...d.files.keys()].join()).not.toMatch(/@|u1|u2/);
  });

  it("bağlama sırasında yazacak bir şey yoksa ilk yazımın öncesi kalıcı dosyaya gider", async () => {
    const d = disk();
    const state = local();
    state.plan = { ...state.plan, days: {} };
    const h = harness(state, { backup: d.writer });
    h.g.put(nj, notita());
    await h.connect();
    const raw = h.g.file(nj)!.raw;
    await bindNow(h);
    await later(h);
    expect(d.files.get(bindFile(1))).toBe(raw);
  });
});

describe("bozuk yerel depo", () => {
  it("iki ayar kaydı ve yeniden açılıştan sonra Drive'daki plan, ayarlar ve kayıtlar durur, takvimde silme olmaz", async () => {
    const g = google(), kv = new Map<string, string>();
    const disk = {
      get: (k: string) => kv.get(k) ?? null,
      set: (k: string, v: string) => { kv.set(k, v); },
      remove: (k: string) => { kv.delete(k); },
    };
    // her açılış: yeni kayıt zinciri ve yeni motor; depo ve Google aynı
    const launch = () => {
      const p = createStatePersistence(disk, DEFAULTS(), () => {});
      const loaded = p.load();
      const h = harness(local(), { g, kv, store: p });
      return { p, h, loaded };
    };

    kv.set(STORAGE_KEY, JSON.stringify(local()));
    const first = launch();
    await first.loaded;
    Object.assign(first.p.getState(), { rest: 200, goal: 5 });
    first.p.getState().entries.push({ id: "kept", date: today, ex: "Deadlift", sets: [{ w: 100, r: 5 }] });
    await first.p.commit();
    g.net.put(nj, notita());
    await first.h.engine.connect();
    await first.h.engine.setCalendar(true);
    expect(await first.h.engine.prepareNotita()).toMatchObject({ ok: true });
    expect(await first.h.engine.confirmNotita()).toBe(true);
    const before = drive(first.h), device = first.h.device(), events = [...g.net.events.keys()];
    expect(before).toMatchObject({ rest: 200, goal: 5, plan: { days: { WE: { prog: "a" } } } });
    expect(events.length).toBeGreaterThan(0);

    kv.set(STORAGE_KEY, "{bozuk");
    g.net.log.length = 0;
    const broken = launch();
    await expect(broken.loaded).rejects.toThrow();
    expect(broken.h.device()).toEqual({ ...device, last: 0 });
    broken.p.getState().rest = 45;
    await broken.p.commit();
    broken.p.getState().goal = 1;
    await broken.p.commit();
    await broken.h.engine.request("open");
    expect(g.net.writes()).toEqual([]);

    const again = launch();
    await again.loaded;
    expect(again.p.getState()).toMatchObject({ rest: 45, goal: 1 });
    // Drive başarısızken Notita ve Takvim çalışmaz
    g.net.fail = key => key === "GET list " + sd ? 500 : undefined;
    await again.h.engine.request("open");
    expect(again.h.engine.status().drive).not.toBeNull();
    expect(g.net.log.some(l => l.includes(nj) || l.includes("cal "))).toBe(false);
    expect(again.h.device().last).toBe(0);
    g.net.fail = null;
    await again.h.engine.syncNow();

    expect(again.h.engine.status()).toMatchObject({ drive: null, notita: null, calendar: null });
    const { days } = before.plan;
    expect(drive(again.h)).toMatchObject({ rest: 200, goal: 5, plan: { days }, gcal: { plan: true, id: before.gcal.id } });
    expect(drive(again.h).programs.map((p: any) => p.id)).toEqual(["a"]);
    expect(drive(again.h).entries.map((e: any) => e.id)).toEqual(["kept"]);
    expect(drive(again.h).deleted).toEqual(before.deleted);
    expect(again.p.getState()).toMatchObject({ rest: 200, goal: 5, plan: { days } });
    expect(g.net.writes().filter(l => l.startsWith("DELETE"))).toEqual([]);
    expect([...g.net.events.keys()]).toEqual(events);
    expect(again.h.device()).toMatchObject({ on: true, last: NOW, account: device.account, notita: { on: true } });
  });
});

describe("küçük açıklar", () => {
  it("yeni takvim ve liste kimliği etkinlikler yazılmadan önce kaydedilir", async () => {
    for (const mode of ["event", "task"]) {
      const start = local();
      start.gcal = { ...start.gcal, mode };
      const h = harness(start);
      h.auth.granted.add(CAL_SCOPE).add(TASKS_SCOPE);
      await h.connect();
      const seen: string[] = [];
      h.g.hook = k => {
        if (k.startsWith("PUT cal ") || (k.startsWith("POST tasks") && k.endsWith("/tasks")))
          seen.push(mode === "task" ? h.saved().gcal.taskList : h.saved().gcal.id);
      };
      await h.engine.setCalendar(true);
      expect(seen.length).toBeGreaterThan(0);
      expect(new Set(seen)).toEqual(new Set([mode === "task" ? "LIST" : "CAL"]));
    }
  });

  it("uygulamada taşınan gün, Notita'da metin düzenlense de kalır", async () => {
    const h = harness();
    await h.bind();
    h.user(s => { s.plan = { ...s.plan, moves: { [today]: { to: "2026-12-26", at: NOW, by: "phone" } } }; });
    const file = h.g.file(nj)!, a = JSON.parse(file.raw);
    const note = a.notes.find((n: any) => n.id === "reptrack-" + today);
    Object.assign(note, { text: note.text + "\nsu al", updatedAt: new Date(NOW + 5000).toISOString() });
    file.raw = JSON.stringify(a); file.version++;
    await h.engine.syncNow();
    expect(h.state().plan.moves![today].to).toBe("2026-12-26");
    expect(h.g.get(nj).notes.find((n: any) => n.id === "reptrack-" + today))
      .toMatchObject({ date: "2026-12-26", text: expect.stringContaining("su al") });
  });

  it("kapatırken yapılmış antrenmanın notu silinmez, tiklenir", async () => {
    const h = harness();
    await h.bind();
    h.user(s => { s.sessions.push({ id: "s", date: today, start: NOW - 5000, end: NOW, prog: "a" } as any); });
    await h.engine.disableNotita();
    expect(h.g.get(nj).notes.map((n: any) => n.task)).toEqual([[today]]);
  });
});
