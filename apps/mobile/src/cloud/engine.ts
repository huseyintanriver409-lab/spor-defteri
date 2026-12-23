/* Senkron motoru (React'siz, native modülsüz; bağımlılıklar dışarıdan).
   Tek sıra: aynı anda tek iş. Sıra: Drive → Notita → Takvim → (state değiştiyse) Drive.
   Drive başarısızsa Notita ve Takvim çalışmaz (boş kurulum planı silmesin). */
import {
  calendarTimeZone, eventPlan, lastCalendarSyncError, runCalendar, taskPlan, type CalendarState,
} from "@spor-defteri/core/calendar";
import { ymd } from "@spor-defteri/core/dates";
import { t } from "@spor-defteri/core/i18n";
import { clearNotita, notitaDates, syncNotita, type NotitaArchive } from "@spor-defteri/core/notita";
import { pruneMoves, type Plan } from "@spor-defteri/core/plan";
import { mergeStates, type State } from "@spor-defteri/core/schema";
import { validateImportPayload } from "@spor-defteri/core/storage";
import { syncOnce, toPayload, type RemoteStore, type SyncResult } from "@spor-defteri/core/sync";
import { calendarClient } from "@spor-defteri/sync/calendar";
import { AuthError, driveStore, RemoteMissing } from "@spor-defteri/sync/drive";
import { NotitaError, notitaClient } from "@spor-defteri/sync/notita";
import { tasksClient } from "@spor-defteri/sync/tasks";
import { visiblePrograms } from "../store/programActions";
import { emptyNotita, loadDevice, saveDevice, type DeviceStorage, type NotitaDevice, type SyncDevice } from "./device";
import {
  CAL_SCOPE, DRIVE_SCOPE, GoogleAuthError, TASKS_SCOPE, type GoogleAccount, type GoogleAuth,
} from "./googleAuth";
import { describeProgram, describeSession } from "./texts";
import { createTriggers, planKey, type Timers, type Trigger } from "./triggers";

/* Store köprüsü (AppStoreContext uygular).
   - flush: çözüldüğünde bekleyen bütün değişiklikler damgalanıp yazılmıştır (bekleme sırasında zincire eklenen
     dahil: zincir sabit kalana dek beklenir). Son kayıt başarısızsa reddeder.
   - getState: güncel state (stateRef.current; yerinde değişir).
   - epoch: state dışarıdan "Değiştir" ile yenilenince artar. replace() ARTIRMAZ.
   - replace: state'i ve anlık görüntüyü (takeSnapshot) çağrı anında, eşzamanlı koyar (damga basmaz);
     dönen promise yazma bitince çözülür.
   - commit: yerinde değişikliği damgalayıp yazar ve ekranı yeniler; yazılamazsa reddeder. */
export interface StoreBridge {
  flush(): Promise<void>;
  getState(): State;
  epoch(): number;
  replace(next: State): Promise<void>;
  commit(): Promise<void>;
}

export type CloudCode = "offline" | "signin" | "scope" | "config" | "missing" | "save" | "failed";
export interface Problem { code: CloudCode; message: string }
export type BackupKind = "first" | "latest" | "bind";
export interface EngineStatus {
  device: SyncDevice;
  busy: boolean;
  drive: Problem | null;
  notita: Problem | null;
  calendar: Problem | null;
  // takvim anahtarı sırada bekliyorsa hedef değeri
  calendarTarget: boolean | null;
  // son eşitlemede Drive'dan gelen değişiklik sayısı
  received: number;
}
export interface Question { message: string; ok: string; cancel: string }
export interface EngineDeps {
  store: StoreBridge;
  auth: GoogleAuth;
  storage: DeviceStorage;
  // Ham Notita yedeği. "bind" gerçek bağlama öncesidir: kalıcı dosyaya yazılır. "first" ilk yedektir:
  // var olan dosyanın üstüne YAZILMAZ. "latest" dönüşümlü.
  backup(raw: string, kind: BackupKind): Promise<void>;
  // Pencere kapatılırsa false çözülmeli
  confirm(question: Question): Promise<boolean>;
  fetch: typeof fetch;
  now?: () => number;
  timeZone?: () => string;
  timers?: Timers;
}
export type PrepareResult = { ok: true; count: number } | { ok: false; problem: Problem };

// "Değiştir" ya da bağlantı kesme: koşu bırakılır
class Stale extends Error {}
interface Run {
  gen: number; epoch: number; interactive: boolean; token: string; scopes: string[];
  retried: boolean; offline: boolean; unauthorized: boolean; saveFailed: boolean;
}
interface Options {
  interactive: boolean;
  // kullanıcı ayarı: Drive denemesinden sonra, başarısız olsa da uygulanır
  apply?: (run: Run) => Promise<void>;
  bind?: { seq: number; account: string };
}
type Moves = NonNullable<Plan["moves"]>;

const sameMoves = (a: Moves = {}, b: Moves = {}) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => a[k]?.to === b[k]?.to && a[k]?.at === b[k]?.at);
};
const problemOf = (code: CloudCode, key: string): Problem => ({ code, message: t(key) });
const SCOPE_NAMES: Record<string, string> = {
  [DRIVE_SCOPE]: "cloud.scope_drive", [CAL_SCOPE]: "cloud.scope_calendar", [TASKS_SCOPE]: "cloud.scope_tasks",
};

// Ham hata metni (yanıt içeriği taşıyabilir) duruma girmez: yalnız bizim çevrili metinlerimiz
function problem(run: Run | null, e: unknown): Problem {
  if (run?.saveFailed) return problemOf("save", "cloud.err_save");
  if (run?.offline) return problemOf("offline", "cloud.offline");
  if (e instanceof GoogleAuthError) {
    if (e.code === "signin" || e.code === "cancelled") return problemOf("signin", "cloud.sheet_expired");
    if (e.code === "offline") return problemOf("offline", "cloud.offline");
    if (e.code === "config") return problemOf("config", "cloud.err_google_config");
    if (e.code === "play") return problemOf("failed", "cloud.err_play_services");
    if (e.code === "scope") {
      const names = (run?.scopes ?? [CAL_SCOPE]).map(s => t(SCOPE_NAMES[s])).join(t("cloud.scope_and"));
      return { code: "scope", message: t("cloud.err_scope_denied", { names }) };
    }
    return problemOf("failed", "cloud.sync_failed");
  }
  if (run?.unauthorized) return problemOf("signin", "cloud.sheet_expired");
  if (e instanceof AuthError) return { code: "scope", message: e.message };
  if (e instanceof NotitaError) return { code: e.code === "missing" ? "missing" : "failed", message: e.message };
  if (e instanceof Error && Object.getPrototypeOf(e) === Error.prototype) return { code: "failed", message: e.message };
  return problemOf("failed", "cloud.sync_failed");
}

const calendarScopes = (g: CalendarState["gcal"]) => [
  ...(g.log || eventPlan(g) || g.planSig ? [CAL_SCOPE] : []),
  ...(taskPlan(g) || g.taskSig ? [TASKS_SCOPE] : []),
];
// Canlı antrenman setleri anında yazılır: süren antrenmanın günü bitmiş sayılmasın (Notita tiki ve
// Google görevi geri alınmaz). O günün bitmiş seansı sessions'ta olduğu için yine sayılır.
function settledEntries(state: State) {
  const day = (state.live as { date?: string } | null)?.date;
  return day ? state.entries.filter(e => e.date !== day) : state.entries;
}
const notitaInput = (state: State, archive: NotitaArchive, now: number, seen: NotitaDevice["dates"]) => ({
  archive, now, seen, device: state.deviceId, plan: state.plan as Plan, programs: visiblePrograms(state) as any,
  sessions: state.sessions as any, entries: settledEntries(state) as any,
});

// Takvim koşusu sürerken yedek "Birleştir" state nesnesini değiştirebilir: yazılanların işareti yenisine
// taşınır, yoksa takvim kimliği kaybolur ve ikinci bir takvim açılır
const CALENDAR_MARKS = ["id", "planSig", "taskSig", "taskList", "dates", "dated"] as const;
function carryCalendar(from: State, to: State, prior: Record<string, unknown>) {
  for (const k of CALENDAR_MARKS)
    if (JSON.stringify(from.gcal[k]) !== JSON.stringify(prior[k])) (to.gcal as any)[k] = from.gcal[k];
  const written = new Set(from.sessions.filter(s => s.cal).map(s => s.id));
  for (const s of to.sessions) if (written.has(s.id)) s.cal = 1;
}

// Geçerli JSON ama bizim biçimimiz olmayan dosya (123, [], {}): birleştirme onu boş ayar sayıp yereli sıfırlardı
function isSyncFile(raw: string) {
  try { return validateImportPayload(JSON.parse(raw)).ok; } catch { return false; }
}
function checkedStore(remote: RemoteStore): RemoteStore {
  return {
    async read() {
      const raw = await remote.read();
      if (raw != null && !isSyncFile(raw)) throw new Error(t("cloud.err_sync_file_corrupt"));
      return raw;
    },
    write: content => remote.write(content),
  };
}
// Google'da açılan takvim ve görev listesinin kimlikleri
const CALENDAR_IDS = ["id", "taskList"] as const;

export function createSyncEngine(deps: EngineDeps) {
  const { store, auth, storage } = deps;
  const now = deps.now ?? Date.now;
  const timeZone = deps.timeZone ?? calendarTimeZone;
  let generation = 0, running = 0, received = 0;
  let tail: Promise<unknown> = Promise.resolve();
  let queued: { interactive: boolean; done: Promise<void> } | null = null;
  let prepared: string | null = null;
  let notitaSeq = 0, binding = 0, toggleSeq = 0;
  let calendarTarget: boolean | null = null;
  // bu oturumda açılan takvim kimlikleri (hesaba bağlı): "Değiştir" ya da bulut ayarları ezse de ikincisi açılmaz
  let kept = { account: "", id: "", taskList: "" };
  const problems: { drive: Problem | null; notita: Problem | null; calendar: Problem | null } =
    { drive: null, notita: null, calendar: null };
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach(fn => fn());

  const device = () => loadDevice(storage);
  const patch = (change: Partial<SyncDevice>) => {
    saveDevice(storage, { ...device(), ...change });
    emit();
  };
  const patchNotita = (change: Partial<NotitaDevice>) => patch({ notita: { ...device().notita, ...change } });
  const clearProblems = () => { problems.drive = problems.notita = problems.calendar = null; };
  const live = () => !!store.getState().live;

  const triggers = createTriggers({
    run: reason => void request(reason),
    key: () => planKey(store.getState()),
    lastSync: () => device().last,
    now,
    timers: deps.timers,
  });
  // Kendi yazdığımız plan değişikliği yeni tetik doğurmasın
  function own<T>(write: () => T): T {
    const before = planKey(store.getState());
    const result = write();
    triggers.own(before, planKey(store.getState()));
    return result;
  }

  function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const result = tail.then(async () => {
      running++;
      emit();
      try { return await job(); }
      finally { running--; emit(); }
    });
    tail = result.then(() => {}, () => {});
    return result;
  }

  const newRun = (gen: number, interactive: boolean): Run => ({
    gen, interactive, epoch: store.epoch(), token: "", scopes: [],
    retried: false, offline: false, unauthorized: false, saveFailed: false,
  });
  const reset = (run: Run) => { run.offline = run.unauthorized = run.saveFailed = false; };
  const stale = (run: Run) => run.gen !== generation || run.epoch !== store.epoch();
  function check(run: Run) {
    if (stale(run)) throw new Stale();
  }
  async function save(run: Run, write: () => Promise<void>) {
    try { await write(); }
    catch (e) { run.saveFailed = true; throw e; }
    check(run);
  }
  const flush = (run: Run) => save(run, () => store.flush());
  const commit = (run: Run) => save(run, () => store.commit());

  // Her istekten önce bayatlık denetimi; 401'de koşu başına bir kez anahtar yenilenir
  const fetcher = (run: Run) => (async (url: any, init: any = {}) => {
    const send = async () => {
      check(run);
      const request = deps.fetch;
      try {
        return await request(url, { ...init, headers: { ...init.headers, Authorization: "Bearer " + run.token } });
      } catch (e) { run.offline = true; throw e; }
    };
    let res = await send();
    if (res.status === 401 && !run.retried) {
      run.retried = true;
      try {
        await auth.clearToken(run.token);
        // tek anahtar verilmiş bütün kapsamları taşır
        run.token = (await auth.token([DRIVE_SCOPE], false)).token;
      } catch { run.unauthorized = true; return res; }
      res = await send();
    }
    if (res.status === 401) run.unauthorized = true;
    return res;
  }) as typeof fetch;

  // Başka Google hesabı: eskisinin eşitleme durumu taşınmaz
  function adopt(account: GoogleAccount) {
    const old = device().account?.id;
    if (old && old !== account.id) {
      prepared = null;
      patch({ account, last: 0, calLast: 0, notita: emptyNotita() });
    } else patch({ account });
  }
  async function session(run: Run, scopes: string[]) {
    check(run);
    run.scopes = scopes;
    const result = await auth.token(scopes, run.interactive);
    check(run);
    run.token = result.token;
    adopt(result.account);
  }

  async function driveStep(run: Run): Promise<boolean> {
    reset(run);
    await flush(run);
    const firstSync = !device().last;
    let allowCreate = false;
    let result: SyncResult | undefined;
    while (!result) {
      try {
        const remote = checkedStore(driveStore(run.token, fetcher(run), { allowCreate }));
        result = await syncOnce(store.getState(), remote, now(), { firstSync });
      } catch (e) {
        check(run);
        if (!(e instanceof RemoteMissing)) throw e;
        const yes = run.interactive && await deps.confirm({
          message: t("cloud.drive_create_q"), ok: t("cloud.drive_create_yes"), cancel: t("cloud.cancel"),
        });
        check(run);
        if (!yes) {
          problems.drive = problemOf("missing", "cloud.drive_missing");
          return false;
        }
        allowCreate = true;
        await flush(run);
      }
    }
    check(run);
    if (result.localChanged) {
      // istek sürerken yapılan değişiklikler kaybolmasın: sonucu şimdiki veriyle bir kez daha birleştir
      await flush(run);
      const current = store.getState();
      // ilk eşitlemede buluttaki ayarlar kazanır (web ile aynı)
      const merged = mergeStates(firstSync ? { ...current, settingsU: 0 } : current, result.state).state;
      const saved = own(() => store.replace(merged));
      await save(run, () => saved);
      received += result.stats.added + result.stats.updated + result.stats.removed;
    }
    patch({ last: now() });
    return true;
  }

  async function notitaStep(run: Run, bind: Options["bind"]) {
    const start = device();
    const binds = !!bind && bind.seq === notitaSeq && bind.account === start.account?.id;
    if (!start.last || !(binds || start.notita.on || start.notita.pendingOff)) return;
    const clearing = !binds && !start.notita.on;
    const dates = start.notita.dates;
    reset(run);
    const client = notitaClient(run.token, store.getState().deviceId, fetcher(run));
    const sync = async (archive: NotitaArchive) => {
      await flush(run);
      const state = store.getState(), at = now();
      const result = syncNotita(notitaInput(state, archive, at, dates));
      // eski kaydırmalar yalnız burada budanır; budanmış hal aynıysa yazılmaz
      const moves = pruneMoves({ ...(state.plan as Plan), moves: result.moves }, ymd(new Date(at))).moves ?? {};
      const moved = !sameMoves(moves, state.plan.moves);
      if (moved) own(() => { state.plan = { ...state.plan, moves }; });
      // Notita'ya yazmadan önce yerelde kalıcı olsun
      if (moved || result.changed) await commit(run);
      return result;
    };
    const clear = async (archive: NotitaArchive) => {
      await flush(run);
      const at = now();
      return clearNotita(archive, at, notitaInput(store.getState(), archive, at, dates));
    };
    // bağlamada yazacak bir şey çıkmadıysa bağlama öncesi hal ilk yazımda yedeklenir
    let saved = false;
    try {
      const { archive } = await client.run(clearing ? clear : sync, async raw => {
        const n = device().notita;
        await deps.backup(raw, binds || n.preBind ? "bind" : n.backedUp ? "latest" : "first");
        saved = true;
        // yazma yanıtsız kalırsa hangi tarihlerin yazıldığı bilinmez: görülenler ancak başarıyla yeniden kurulur
        patchNotita({ preBind: undefined, dates: undefined });
      });
      check(run);
      const seen = notitaDates(archive);
      if (clearing) patchNotita({ pendingOff: false, dates: undefined });
      // bağlarken araya kapatma girdiyse açılmaz; bekleyen temizlik sıradaki koşuda
      else if (binds && bind!.seq === notitaSeq) {
        patchNotita({ on: true, pendingOff: false, backedUp: true, preBind: saved ? undefined : true, last: now(), dates: seen });
      }
      else patchNotita({ last: now(), dates: seen });
    } catch (e) {
      check(run);
      if (clearing && e instanceof NotitaError && e.code === "missing") patchNotita({ pendingOff: false });
      else problems.notita = problem(run, e);
    }
  }

  // boş kimlikleri saklananla doldurur; var olan ezilmez
  function fillCalendar(g: State["gcal"]) {
    if (kept.account !== device().account?.id) return false;
    let filled = false;
    for (const k of CALENDAR_IDS) if (!g[k] && kept[k]) { g[k] = kept[k]; filled = true; }
    return filled;
  }
  // Bu koşuda Google'da açılan kimlikler: sonradan "Değiştir" gelse de unutulmaz
  function keepCalendar(made: State["gcal"], prior: State["gcal"]) {
    const ids = CALENDAR_IDS.filter(k => made[k] && made[k] !== prior[k]);
    if (!ids.length) return;
    const account = device().account?.id ?? "";
    if (kept.account !== account) kept = { account, id: "", taskList: "" };
    for (const k of ids) kept[k] = made[k];
  }
  // Saklanan kimlikler şimdiki state'e konur. Damga basılmaz, yedekteki ayarlar sırf bu yüzden buluttan yeni
  // sayılmaz.
  async function restoreCalendar() {
    await store.flush();
    const latest = store.getState();
    if (fillCalendar(latest.gcal)) await own(() => store.replace(latest));
  }

  async function calendarStep(run: Run) {
    const g = store.getState().gcal;
    const active = g.log || g.plan || g.planSig || g.taskSig;
    reset(run);
    try {
      // takvim kapalı bir yedek dönse de kimlik kalır
      if (!active) return await save(run, restoreCalendar);
      await session(run, calendarScopes(g));
      await save(run, restoreCalendar);
      const state = store.getState(), gcal = state.gcal;
      const before = { plan: gcal.planSig, task: gcal.taskSig };
      const prior = JSON.parse(JSON.stringify(gcal));
      const request = fetcher(run);
      // Google'da açılan takvimin/listenin kimliği hemen kaydedilir: uygulama yazım bitmeden kapanırsa
      // sonraki koşu ikincisini açmasın
      const saveId = async (key: (typeof CALENDAR_IDS)[number], id: string) => {
        gcal[key] = id;
        keepCalendar(gcal, prior);
        if (!stale(run)) {
          const latest = store.getState();
          if (latest !== state) carryCalendar(state, latest, prior);
          await commit(run);
        }
        return id;
      };
      const calendar = calendarClient(run.token, request), tasks = tasksClient(run.token, request);
      let failed = false;
      // kapatırken silinemeyen kaldıysa imza geri konur: sonraki koşuda yeniden denenir
      const retryDelete = () => {
        if (gcal.plan) return;
        if (before.plan && gcal.dates?.length) gcal.planSig ||= before.plan;
        if (before.task) gcal.taskSig ||= before.task;
      };
      try {
        await runCalendar({ ...state, programs: visiblePrograms(state), entries: settledEntries(state) } as unknown as CalendarState,
          { ...calendar, createCalendar: async (...a) => saveId("id", await calendar.createCalendar(...a)) },
          { describeProgram, describeSession: s => describeSession(state, s), timeZone: timeZone(), now: now() },
          taskPlan(gcal) || gcal.taskSig
            ? { ...tasks, createList: async title => saveId("taskList", await tasks.createList(title)) } : undefined);
      } finally {
        failed = !!lastCalendarSyncError;
        keepCalendar(gcal, prior);
        // yarıda kalsa da yazılanların işaretleri kaydedilir
        if (!stale(run)) {
          if (failed) retryDelete();
          const latest = store.getState();
          if (latest !== state) carryCalendar(state, latest, prior);
          await commit(run);
        } else {
          if (run.gen !== generation) {
            // bağlantı kesildi: yarım kalan silme, yeniden bağlanınca tamamlansın
            retryDelete();
            const latest = store.getState();
            // aynı anda "Birleştir" olduysa işaretler yenisine taşınır
            if (latest !== state && run.epoch === store.epoch()) carryCalendar(state, latest, prior);
            await store.commit();
          }
          await restoreCalendar();
        }
      }
      check(run);
      if (failed) {
        problems.calendar = run.offline || run.unauthorized
          ? problem(run, null) : problemOf("failed", "cloud.cal_write_failed");
      } else patch({ calLast: now() });
    } catch (e) {
      check(run);
      problems.calendar = problem(run, e);
    }
  }

  async function pass(run: Run, options: Options) {
    if (!device().on) return;
    clearProblems();
    received = 0;
    const drive = async () => {
      try {
        if (!run.token) await session(run, [DRIVE_SCOPE]);
        return await driveStep(run);
      } catch (e) {
        check(run);
        problems.drive = problem(run, e);
        return false;
      }
    };
    const ok = await drive();
    check(run);
    // anahtar değişikliği de "gönderilmemiş" sayılsın diye apply'dan önce
    const sent = ok ? JSON.stringify(toPayload(store.getState())) : "";
    if (options.apply) {
      try { await options.apply(run); }
      catch (e) {
        check(run);
        problems.calendar = problem(run, e);
      }
    }
    if (!ok) return;
    await notitaStep(run, options.bind);
    await calendarStep(run);
    check(run);
    if (JSON.stringify(toPayload(store.getState())) !== sent) await drive();
  }

  // "Değiştir" araya girerse koşu yeni state ile baştan başlar
  async function perform(options: Options, gen: number) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return await pass(newRun(gen, options.interactive), options); }
      catch (e) {
        if (!(e instanceof Stale)) {
          problems.drive = problem(null, e);
          return;
        }
        if (gen !== generation) return;
      }
    }
  }

  // Tetikler: çalışırken gelen istekler birikip en çok bir tekrar koşusu olur
  function request(reason: Trigger): Promise<void> {
    if (!device().on) return Promise.resolve();
    const interactive = reason === "manual";
    if (queued) {
      queued.interactive ||= interactive;
      return queued.done;
    }
    const next = { interactive, done: Promise.resolve() };
    const gen = generation;
    queued = next;
    next.done = enqueue(async () => {
      if (queued === next) queued = null;
      // bağlantı kesildiyse ya da motor bırakıldıysa sıradaki istek koşmaz
      if (gen !== generation) return;
      await perform({ interactive: next.interactive && !live() }, gen);
    });
    return next.done;
  }

  function connect(): Promise<void> {
    const gen = generation;
    return enqueue(async () => {
      if (gen !== generation) return;
      problems.drive = null;
      try {
        const account = await auth.signIn();
        if (gen !== generation) return;
        adopt(account);
        patch({ on: true });
      } catch (e) {
        // vazgeçmek hata değil
        if (gen === generation && !(e instanceof GoogleAuthError && e.code === "cancelled")) problems.drive = problem(null, e);
        return;
      }
      // açık bir "Bağlan" dokunuşu: canlı antrenmanda da pencere açabilir
      await perform({ interactive: true }, gen);
    });
  }

  // Yerel antrenman verisine dokunmaz. Koşan iş artık yazmaz.
  function disconnect(): Promise<void> {
    // bekleyen ya da koşan "kapat" düşmesin; bekleyen "aç" iptal kalır
    const off = calendarTarget === false;
    generation++;
    prepared = null;
    queued = null;
    calendarTarget = null;
    clearProblems();
    const d = device();
    // hesap kimliği ve son eşitleme kalır: aynı hesap dönerse normal birleştirme olur (bağlantısızken
    // yapılan ayarlar ezilmez) ve bekleyen Notita temizliği sürer. Başka hesapta adopt sıfırlar.
    patch({
      on: false, calLast: 0,
      account: d.account && { id: d.account.id, email: "", name: "", photo: "" },
      notita: { ...d.notita, on: false, last: 0 },
    });
    return enqueue(async () => {
      // yalnız yerelde kapanır (koşan iş bittikten sonra); Google'daki silme yeniden bağlanınca
      if (off) try {
        await store.flush();
        own(() => { Object.assign(store.getState().gcal, { plan: false, log: false }); });
        await store.commit();
      } catch { problems.calendar = problemOf("save", "cloud.err_save"); }
      try { await auth.signOut(); } catch {}
    });
  }

  function setCalendar(on: boolean): Promise<void> {
    if (!device().on) return Promise.resolve();
    const gen = generation, seq = ++toggleSeq;
    calendarTarget = on;
    emit();
    return enqueue(async () => {
      try {
        if (gen !== generation) return;
        const interactive = !live();
        const switched = (g: State["gcal"]) => ({ plan: on, log: on && g.mode !== "task" });
        if (on) {
          const g = store.getState().gcal;
          const run = newRun(gen, interactive);
          run.scopes = calendarScopes({ ...g, ...switched(g) });
          try {
            const result = await auth.token(run.scopes, interactive);
            if (gen !== generation) return;
            adopt(result.account);
          } catch (e) {
            // izin alınamadı: anahtar açılmaz
            if (gen === generation) problems.calendar = problem(run, e);
            return;
          }
        }
        await perform({
          interactive,
          apply: async run => {
            await flush(run);
            const g = store.getState().gcal;
            Object.assign(g, switched(g));
            await commit(run);
          },
        }, gen);
      } finally {
        if (seq === toggleSeq) calendarTarget = null;
      }
    });
  }

  // 1. aşama: deneme kopyasında tam tur + ham yedek. Gerçek dosyaya, state'e, cihaz durumuna Notita izi yok.
  function prepareNotita(): Promise<PrepareResult> {
    const gen = generation, seq = notitaSeq;
    prepared = null;
    const fail = (p: Problem): PrepareResult => ({ ok: false, problem: p });
    return enqueue(async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (gen !== generation || !device().on) break;
        const run = newRun(gen, !live());
        try {
          clearProblems();
          received = 0;
          try {
            await session(run, [DRIVE_SCOPE]);
            if (!await driveStep(run)) return fail(problems.drive!);
          } catch (e) {
            check(run);
            return fail(problems.drive = problem(run, e));
          }
          reset(run);
          const client = notitaClient(run.token, store.getState().deviceId, fetcher(run));
          const result = await client.rehearse(async archive => {
            await flush(run);
            return syncNotita(notitaInput(store.getState(), archive, now(), device().notita.dates));
          }, raw => deps.backup(raw, device().notita.backedUp ? "latest" : "first"));
          check(run);
          // hazırlık sürerken kapatıldıysa onaya sunulmaz
          if (seq !== notitaSeq) break;
          prepared = device().account!.id;
          return { ok: true, count: result.stats.created } as PrepareResult;
        } catch (e) {
          if (!stale(run)) return fail(problems.notita = problem(run, e));
        }
      }
      return fail(problemOf("failed", "cloud.sync_failed"));
    });
  }

  // 2. aşama: kullanıcı onayladı
  function confirmNotita(): Promise<boolean> {
    const account = prepared, gen = generation, seq = notitaSeq;
    prepared = null;
    if (!account || account !== device().account?.id) return Promise.resolve(false);
    binding++;
    return enqueue(async () => {
      try {
        if (gen !== generation || seq !== notitaSeq) return false;
        await perform({ interactive: !live(), bind: { seq, account } }, gen);
        return device().notita.on;
      } finally { binding--; }
    });
  }
  function cancelNotita() {
    prepared = null;
  }
  // Tiksiz notlar silinir; olmuyorsa pendingOff kalır ve sonraki koşuda denenir
  function disableNotita(): Promise<void> {
    prepared = null;
    notitaSeq++;
    const n = device().notita;
    if (!n.on && !n.pendingOff && !binding) return Promise.resolve();
    patchNotita({ on: false, pendingOff: true });
    const gen = generation;
    return enqueue(async () => {
      if (gen === generation) await perform({ interactive: !live() }, gen);
    });
  }

  return {
    status: (): EngineStatus => ({ device: device(), busy: running > 0, ...problems, calendarTarget, received }),
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    triggers,
    request,
    syncNow: () => request("manual"),
    connect,
    disconnect,
    setCalendar,
    prepareNotita,
    confirmNotita,
    cancelNotita,
    disableNotita,
    // sıradaki bütün işler bitince çözülür
    idle: () => tail.then(() => {}),
    dispose() {
      generation++;
      queued = null;
      triggers.dispose();
      listeners.clear();
    },
  };
}
export type SyncEngine = ReturnType<typeof createSyncEngine>;
