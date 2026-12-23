/* ---------- Google Takvim eşitlemesi (istemciden bağımsız) ----------
   Uygulama yalnız kendi oluşturduğu "Spor Defteri" takvimine yazar (kapsam calendar.app.created).
   - Biten antrenmanlar (sessions) gerçek başlangıç/bitiş saatiyle etkinlik olur. Yazılan oturuma cal: 1
     işareti konur; işaret Drive ile eşitlendiği için takvim izni tek cihazda olsa da bütün cihazların
     antrenmanları yazılır.
   - Haftalık plan, her tarih için ayrı ve hatırlatmalı bir etkinliktir: bugünden planın bitiş tarihine
     (plan.until) kadar, bitiş yoksa HORIZON_DAYS ilerisine kadar (her açılışta ilerler). Yazılan tarihler
     gcal.dates'te tutulur; plan değişince imzası (planSig) değişir, plandan çıkan tarihler silinir, kalanlar
     yeniden yazılır. Geçmişteki bitmemiş planlar silinir; tamamlanan antrenmanlar korunur.
   - O gün antrenman bitince ilk oturum aynı tarih kimliğiyle "✅" etkinliği olarak yazılır: takvimdeki plan
     etkinliği tamamlandıya döner, yanında ikinci bir etkinlik açılmaz.
   Etkinlik kimlikleri kayıttan türetilir: aynı oturum iki cihazdan yazılsa da tek etkinlik olur.
   Görev modu (gcal.mode = "task"): plan etkinlik yerine uygulamanın "Spor Defteri" görev listesine her tarih için
   tikli bir Google görevi olur (Google görevlere saat koydurmaz: takvimde saatsiz görünür). O gün antrenman
   bitince görev tamamlandı olarak işaretlenir. Görev kimliğini Google verir; bu yüzden her çalıştırmada listedeki
   görevler okunup tarihlerine göre eşlenir (iki cihaz aynı anda yazsa da fazlası silinir). Son BACKFILL_DAYS
   içinde antrenman yapılmış (oturumu ya da kaydı olan) ama görevi olmayan günler tamamlanmış görev olarak eklenir. */
import { pad, parse, ymd } from "./dates.ts";
import { programName } from "./programs.ts";
import { t, lang } from "./i18n.ts";
import { activeMoves, codeOf, isRot, planOccurrences, untilOf, type Plan } from "./plan.ts";
export type { Plan };

export const CAL_SUMMARY = "Spor Defteri";
export const calDescription = (): string => t("cloud.cal_description");
// takvim açılınca en fazla bu kadar gün geriye bakılır; bir çalıştırmada en fazla bu kadar oturum yazılır
export const BACKFILL_DAYS = 30;
export const MAX_PER_RUN = 20;
// bitiş tarihi yoksa plan bu kadar gün ilerisine yazılır; bitiş tarihi en fazla bu kadar ileride olabilir
export const HORIZON_DAYS = 56;
export const MAX_UNTIL_DAYS = 366;
// bir çalıştırmada en fazla bu kadar plan etkinliği yazılır, kalanı sonraki sefere
export const MAX_PLAN_PER_RUN = 60;
export const DONE_MARK = "✅ ";

export const SYNC_LOOKBACK_DAYS = 60;
// No upper bound: explicit plans can extend MAX_UNTIL_DAYS into the future.
export function syncSince(today = new Date()): string {
  return ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() - SYNC_LOOKBACK_DAYS));
}
export let lastCalendarSyncError: { operation: string; message: string } | null = null;
function recordSyncError(operation: string, error: unknown): void {
  lastCalendarSyncError = { operation, message: error instanceof Error ? error.message : String(error) };
  (globalThis as { console?: { warn?: (...args: unknown[]) => void } }).console?.warn?.("[calendar sync]", operation, error);
}

const WEEKDAYS: [string, number][] = [["MO", 1], ["TU", 2], ["WE", 3], ["TH", 4], ["FR", 5], ["SA", 6], ["SU", 0]];

export interface CalendarClient {
  getEvent(calendarId: string, eventId: string): Promise<{ completed: boolean } | null>;
  listDayEvents?(calendarId: string, since?: string): Promise<{ date: string; completed: boolean }[]>;
  createCalendar(summary: string, description: string, timeZone: string): Promise<string>;
  // aynı kimlikle varsa günceller (silinmişse geri getirir), yoksa oluşturur
  upsertEvent(calendarId: string, eventId: string, body: object): Promise<void>;
  // etkinlik zaten yoksa hata vermez
  deleteEvent(calendarId: string, eventId: string): Promise<void>;
}
// Takvim Google'da silinmiş: yeniden oluşturulmalı
export class CalendarMissing extends Error {}

export interface Task { id: string; title?: string; notes?: string; due?: string; status?: string }
export interface TasksClient {
  getTask(listId: string, id: string): Promise<Task | null>;
  createList(title: string): Promise<string>;
  // due tarihi dueMin ("YYYY-MM-DD") ve sonrası olan görevler, tamamlananlar dahil
  listTasks(listId: string, dueMin: string): Promise<Task[]>;
  insertTask(listId: string, body: object): Promise<void>;
  patchTask(listId: string, id: string, body: object): Promise<void>;
  // görev zaten yoksa hata vermez
  deleteTask(listId: string, id: string): Promise<void>;
}
// Görev listesi Google'da silinmiş: yeniden oluşturulmalı
export class TaskListMissing extends Error {}

// Saf ES2022 UTF-8 kodlayıcı (TextEncoder gerektirmez; tarayıcı, Node ve React Native/Hermes'te aynı sonucu verir)
function utf8Bytes(str: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let cp = str.codePointAt(i)!;
    if (cp > 0xffff) i++;
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return bytes;
}

// Google etkinlik kimliği yalnız base32hex (0-9, a-v) karakterlerinden oluşabilir, 5-1024 uzunlukta.
// Kayıt anahtarı UTF-8 onaltılık kodlanır (0-9a-f ⊂ base32hex); önek de bu alfabeden seçildi.
export const eventId = (prefix: string, raw: string): string =>
  prefix + utf8Bytes(raw).map(b => b.toString(16).padStart(2, "0")).join("");
export const sessionEventId = (sessionId: string) => eventId("sdses", sessionId);
export const dayEventId = (date: string) => eventId("sdgun", date);
// eski sürümün haftalık tekrarlayan plan etkinlikleri (artık yalnız silmek için)
export const planEventId = (dayCode: string) => eventId("sdplan", dayCode);

// Yerel saatle "YYYY-MM-DDTHH:MM:00" (tekrarlayan etkinlikler saat dilimiyle birlikte bunu ister)
export const localDateTime = (d: Date) => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;

export interface Program { id: string; name: string; lib?: string; customName?: boolean; items: { ex: string; sets: number; reps?: string }[] }

// Takvimdeki planın neye göre yazıldığı. Bugünün tarihini içermez: aynı plan her gün yeniden yazılmaz.
// Önek, imzanın tarihli plana ait olduğunu gösterir; eski sürüm (tekrarlayan etkinlik) "[" ile başlayan imza yazar.
export const SIG_PREFIX = "d1:";
export function calendarTimeZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
}
export function planSignature(plan: Plan, programs: Program[], timeZone = calendarTimeZone()): string {
  const moves = activeMoves(plan, programs);
  return SIG_PREFIX + JSON.stringify([lang(), timeZone, plan.dur, plan.remind, plan.until || "", WEEKDAYS.map(([code]) => {
    const d = plan.days[code], p = d && programs.find(x => x.id === d.prog);
    return p ? [code, d!.time || "19:00", programName(p), p.items] : [code];
  }),
  // sırayla planda tarihlerin programı sıraya ve başlangıcına bağlı (sabit planın imzası eskisiyle aynı kalır)
  ...(isRot(plan) ? [["rot", plan.anchor || "", plan.shift || 0, plan.rot!.map(id => { const p = programs.find(x => x.id === id); return p ? [programName(p), p.items] : id; })]] : []),
  ...(moves.length ? [["moves", moves]] : [])]);
}

export interface PlannedDay { date: string; code: string; time: string; p: Program }

// Bitiş tarihi asıl günü sınırlar; hedef gün takvim ufkuna kadar uzayabilir.
export function plannedDates(plan: Plan, programs: Program[], today: Date): PlannedDay[] {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + (plan.until ? MAX_UNTIL_DAYS : HORIZON_DAYS));
  const days = planOccurrences(plan, programs, ymd(today), ymd(end));
  const ids = new Set(programs.map(p => p.id));
  const out: PlannedDay[] = [];
  for (let i = 0; i < days.length;) {
    const { date, time, p } = days[i++];
    const code = codeOf(parse(date)); // hedef tarihin günü; saat asıl günden
    const group = [p];
    while (days[i]?.date === date) group.push(days[i++].p);
    if (group.length === 1) { out.push({ date, code, time, p }); continue; }
    // Google'da tarih başına tek kayıt var. Birleşik program yalnız bu çıktı için.
    let id = "combined:" + date;
    while (ids.has(id)) id += "+";
    out.push({ date, code, time, p: { id, name: group.map(programName).join(" + "),
      items: group.flatMap(x => x.items.map(item => ({ ...item }))) } });
  }
  return out;
}

export function plannedEvent(x: PlannedDay, plan: Plan, opts: { timeZone: string; describe: (p: Program) => string }) {
  const [h, m] = x.time.split(":").map(Number);
  const start = parse(x.date); start.setHours(h, m, 0, 0);
  const end = new Date(start.getTime() + (plan.dur || 60) * 60000);
  return {
    summary: t("programs.workout_title", { name: programName(x.p) }),
    description: opts.describe(x.p),
    start: { dateTime: localDateTime(start), timeZone: opts.timeZone },
    end: { dateTime: localDateTime(end), timeZone: opts.timeZone },
    reminders: plan.remind > 0 ? { useDefault: false, overrides: [{ method: "popup", minutes: plan.remind }] } : { useDefault: false },
    status: "confirmed",
  };
}

export interface Session { id: string; date: string; start: number; end: number; prog?: string | null; cal?: number }

export function sessionEvent(s: Session, text: { title: string; details: string }) {
  return {
    summary: DONE_MARK + text.title,
    description: text.details,
    start: { dateTime: new Date(s.start).toISOString() },
    end: { dateTime: new Date(Math.max(s.end, s.start + 60000)).toISOString() },
    reminders: { useDefault: false },
    status: "confirmed",
  };
}

// Günün ilk antrenmanı o tarihin plan etkinliğinin yerine yazılır; aynı gün başka bir antrenman
// önce başladıysa ya da zaten yazıldıysa kendi kimliğiyle ayrı etkinlik olur
export function sessionTargetId(s: Session, sessions: Session[]): string {
  const same = sessions.filter(x => x.date === s.date && x.id !== s.id && x.end);
  return same.some(x => x.cal || x.start < s.start) ? sessionEventId(s.id) : dayEventId(s.date);
}

// Henüz takvime yazılmamış, son BACKFILL_DAYS içinde biten oturumlar (eskiden yeniye, en fazla MAX_PER_RUN)
export function pendingSessions(sessions: Session[], now: number): Session[] {
  const since = now - BACKFILL_DAYS * 864e5;
  return sessions.filter(s => !s.cal && s.end && s.end > since).sort((a, b) => a.end - b.end).slice(0, MAX_PER_RUN);
}

export interface CalendarState {
  gcal: { log: boolean; plan: boolean; id: string; planSig: string; dates?: string[]; dated?: number; mode?: string; taskList?: string; taskSig?: string };
  plan: Plan; programs: Program[]; sessions: Session[];
  // görev modunda geçmiş antrenman günleri için (elle ya da Claude'la girilen kayıtların oturumu olmayabilir)
  entries?: { date: string; sets?: unknown[] }[];
}
export interface CalendarHelpers {
  describeProgram: (p: Program) => string;
  describeSession: (s: Session) => { title: string; details: string };
  timeZone: string;
  now?: number;
}

// Gerekenleri takvime yazar. state'i yerinde değiştirir (takvim kimliği, planSig, oturumlardaki cal işareti);
// hata olursa o ana kadar yapılanlar state'te kalır, çağıran her durumda kaydetmelidir.
// tasks: görev modunda (ya da görevlerde eski plan kaldıysa) görev istemcisi; yoksa görevlere dokunulmaz
export async function runCalendar(state: CalendarState, client: CalendarClient, h: CalendarHelpers, tasks?: TasksClient) {
  lastCalendarSyncError = null;
  try { return await syncCalendar(state, client, h, tasks); }
  catch (error) { recordSyncError("sync", error); throw error; }
}
async function syncCalendar(state: CalendarState, client: CalendarClient, h: CalendarHelpers, tasks?: TasksClient) {
  const g = state.gcal, now = h.now ?? Date.now(), out = { written: 0, planUpdated: false, created: false, ticked: 0 };
  if (tasks && (taskPlan(g) || g.taskSig)) await runTasks(state, tasks, h, out);
  // plan kapatıldıysa ama takvimde hâlâ plan varsa (planSig dolu) silinmesi gerekir
  if (!g.log && !eventPlan(g) && !g.planSig) return out;
  const ensure = async () => {
    if (!g.id) { g.id = await client.createCalendar(CAL_SUMMARY, calDescription(), h.timeZone); out.created = true; }
    return g.id;
  };
  // takvim kullanıcı tarafından silinmişse bir kez yeniden oluşturup tekrar dener; plan da yeniden yazılır
  const withCal = async (fn: (calId: string) => Promise<void>) => {
    try { await fn(await ensure()); }
    catch (e) {
      if (!(e instanceof CalendarMissing)) throw e;
      g.id = ""; g.planSig = ""; g.dates = [];
      await fn(await ensure());
    }
  };

  if (g.log) {
    for (const s of pendingSessions(state.sessions, now)) {
      await withCal(cal => client.upsertEvent(cal, sessionTargetId(s, state.sessions), sessionEvent(s, h.describeSession(s))));
      s.cal = 1; out.written++;
    }
  }

  const deleteEventIfUnfinished = async (id: string) => {
    try {
      const fresh = await client.getEvent(g.id, id);
      if (!fresh) return true;
      if (fresh.completed) return false;
      await client.deleteEvent(g.id, id);
      return true;
    } catch (e) { recordSyncError("deleteEvent", e); return false; }
  };

  // eski sürümün haftalık tekrarlayan etkinlikleri silinir: ilk sefer ve eski sürümde kalmış bir cihaz
  // onları yeniden yazdıysa (imzası eski biçimde)
  if (!g.dated || (g.planSig && !g.planSig.startsWith(SIG_PREFIX))) {
    let deleted = true;
    if (g.id) for (const [code] of WEEKDAYS) {
      try { await withCal(cal => client.deleteEvent(cal, planEventId(code))); }
      catch (e) { deleted = false; recordSyncError("deleteLegacyEvent", e); }
    }
    g.dated = deleted ? 1 : 0;
  }

  // geçmiş tarihler ve antrenmanı yapılmış günler artık planın değil (yapılan gün ✅ etkinliğiyle değişti)
  const today = ymd(new Date(now));
  const done = new Set([...state.sessions.filter(s => s.end).map(s => s.date),
    ...(state.entries || []).filter(e => e.sets?.length).map(e => e.date)]);
  // Recover dates forgotten by older clients. Remove mappings only after successful deletion.
  let remote: { date: string; completed: boolean }[] = [];
  // Listing or deleting old events must not block writing the new plan; leftovers are retried on the next sync.
  if (g.id && client.listDayEvents) { try { await withCal(async cal => { remote = await client.listDayEvents!(cal, syncSince(new Date(now))); }); } catch (e) { recordSyncError("listDayEvents", e); } }
  for (const e of remote) if (e.completed) done.add(e.date);
  g.dates = [...new Set([...(g.dates || []), ...remote.filter(e => e.date < today).map(e => e.date)])];
  const failed = new Set<string>();
  for (const d of [...g.dates]) {
    if (d < today && !done.has(d)) {
      if (!await deleteEventIfUnfinished(dayEventId(d))) { failed.add(d); continue; }
      g.dates = g.dates.filter(x => x !== d); out.planUpdated = true;
    }
  }
  g.dates = g.dates.filter(d => (d >= today || failed.has(d)) && !done.has(d));
  const want = eventPlan(g) ? plannedDates(state.plan, state.programs, new Date(now)).filter(x => !done.has(x.date)) : [];
  const target = eventPlan(g) ? planSignature(state.plan, state.programs, h.timeZone) : "";
  const changed = target !== g.planSig;
  const keep = new Set(want.map(x => x.date));
  for (const d of [...g.dates]) {
    if (!keep.has(d) && !failed.has(d)) {
      if (!await deleteEventIfUnfinished(dayEventId(d))) { failed.add(d); continue; }
      g.dates = g.dates.filter(x => x !== d); out.planUpdated = true;
    }
  }
  if (changed) {
    // Retain failed deletions after accepting the new signature; retry on every sync.
    g.dates = [...failed];
    g.planSig = target; out.planUpdated = true;
  }
  let n = 0;
  for (const x of want) {
    if (g.dates.includes(x.date)) continue;
    if (n++ >= MAX_PLAN_PER_RUN) break;
    await withCal(cal => client.upsertEvent(cal, dayEventId(x.date), plannedEvent(x, state.plan, { timeZone: h.timeZone, describe: h.describeProgram })));
    g.dates.push(x.date); out.planUpdated = true;
  }
  return out;
}

// Plan etkinlik olarak mı, görev olarak mı konuyor
export const taskPlan = (g: CalendarState["gcal"]) => g.plan && g.mode === "task";
export const eventPlan = (g: CalendarState["gcal"]) => g.plan && g.mode !== "task";
// O an hangi imzanın güncel olması gerekiyor (plan değişince yeniden yazmak için)
export const currentSig = (g: CalendarState["gcal"]) => taskPlan(g) ? g.taskSig || "" : g.planSig;

export const TASK_LIST = "Spor Defteri";
const taskTitle = (name: string) => t("programs.workout_title", { name });
export const TASK_MARK = "[spor-defteri]";
const isWorkoutTask = (task: Task) => (task.notes || "").split(/\r?\n/).includes(TASK_MARK);
const markedNotes = (notes: string) => isWorkoutTask({ id: "", notes }) ? notes : (notes ? notes + "\n" : "") + TASK_MARK;
const dueOf = (date: string) => `${date}T00:00:00.000Z`;

// Görev modu: plandaki tarihler görev olur, antrenmanı yapılan günün görevi tiklenir; plandan çıkan
// tamamlanmamış görevler (geçmiştekiler dahil) silinir. Yalnız uygulamanın antrenman görevlerine dokunulur.
async function runTasks(state: CalendarState, tc: TasksClient, h: CalendarHelpers, out: { planUpdated: boolean; ticked: number }) {
  const g = state.gcal, now = new Date(h.now ?? Date.now()), today = ymd(now);
  const since = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - BACKFILL_DAYS));
  let list: Task[] = [];
  if (g.taskList) {
    try { list = await tc.listTasks(g.taskList, syncSince(now)); }
    catch (e) { if (!(e instanceof TaskListMissing)) throw e; g.taskList = ""; }
  }
  const deleteTaskIfUnfinished = async (id: string) => {
    try {
      const fresh = await tc.getTask(g.taskList!, id);
      if (!fresh) return true;
      if (fresh.status === "completed" || !isWorkoutTask(fresh)) return false;
      await tc.deleteTask(g.taskList!, id);
      return true;
    } catch (e) { recordSyncError("deleteTask", e); return false; }
  };
  const days = plannedDates(state.plan, state.programs, now);
  const want = taskPlan(g) ? days : [];
  if (!g.taskList) {
    if (!want.length) { g.taskSig = ""; return; }
    g.taskList = await tc.createList(TASK_LIST);
  }
  const done = new Set([...state.sessions.filter(s => s.end).map(s => s.date), ...(state.entries || []).filter(e => e.sets?.length).map(e => e.date)]);
  const byDate = new Map<string, Task>();
  const byDay = new Map(days.map(x => [x.date, x]));
  for (const task of list) {
    if (!task.due || isWorkoutTask(task)) continue;
    const x = byDay.get(task.due.slice(0, 10));
    if (!x || task.title !== taskTitle(programName(x.p)) ||
        (task.notes && task.notes !== h.describeProgram(x.p))) continue;
    const notes = markedNotes(task.notes || "");
    try { await tc.patchTask(g.taskList, task.id, { notes }); }
    catch { continue; } // Persist ownership before destructive operations.
    task.notes = notes;
  }
  for (const t of list.filter(t => t.due && isWorkoutTask(t))) {
    const d = t.due!.slice(0, 10), other = byDate.get(d);
    // iki cihaz aynı tarihe görev açtıysa biri kalır (tamamlanmış olan tercih edilir)
    if (other) {
      const drop = other.status === "completed" || t.status !== "completed" ? t : other;
      if (drop.status !== "completed") await deleteTaskIfUnfinished(drop.id);
      if (drop === other) byDate.set(d, t);
    } else byDate.set(d, t);
  }
  for (const [d, t] of byDate) if (done.has(d) && t.status !== "completed") { await tc.patchTask(g.taskList, t.id, { status: "completed", notes: markedNotes(t.notes || "") }); t.status = "completed"; out.ticked++; }
  // planlı olmayan ya da plan kurulmadan önce yapılmış antrenmanlar: tamamlanmış görev olarak eklenir
  if (want.length) for (const d of [...done].filter(d => d >= since && d <= today && !byDate.has(d)).sort()) {
    const ses = state.sessions.find(s => s.date === d && s.prog);
    const p = (ses && state.programs.find(x => x.id === ses.prog)) || byDay.get(d)?.p || plannedOn(state.plan, state.programs, d);
    await tc.insertTask(g.taskList, { title: taskTitle(p ? programName(p) : t("cloud.free_workout")), notes: markedNotes(p ? h.describeProgram(p) : ""), due: dueOf(d), status: "completed" });
    byDate.set(d, { id: "", status: "completed" }); out.ticked++;
  }
  const wantBy = new Map(want.map(x => [x.date, x]));
  for (const [d, t] of byDate) {
    if (!done.has(d) && t.status !== "completed" && !wantBy.has(d) && await deleteTaskIfUnfinished(t.id)) { byDate.delete(d); out.planUpdated = true; }
  }
  let n = 0;
  for (const x of want) {
    const t = byDate.get(x.date), owned = !!t && isWorkoutTask(t);
    // uygulamaya ait görevin açıklaması her seferinde güncel şablondan kurulur; diğerleri mevcut notu korur
    const body = { title: taskTitle(programName(x.p)), notes: markedNotes(owned || !t?.notes ? h.describeProgram(x.p) : t.notes) };
    if (t && (t.status === "completed" || (t.title === body.title && (t.notes || "") === body.notes))) continue;
    if (n++ >= MAX_PLAN_PER_RUN) break;
    if (t) await tc.patchTask(g.taskList, t.id, body);
    else await tc.insertTask(g.taskList, { ...body, due: dueOf(x.date), status: done.has(x.date) ? "completed" : "needsAction" });
    out.planUpdated = true;
  }
  g.taskSig = want.length ? planSignature(state.plan, state.programs, h.timeZone) : "";
}

// Çakışmada günün kendi programı öncelikli.
export function plannedOn(plan: Plan, programs: Program[], date: string): Program | null {
  // Biçimi bozuk bitiş tarihi burada eskisi gibi metin olarak sınırlar (plannedDates onu yok sayar).
  if (plan.until && !untilOf(plan) && date > plan.until) return null;
  return planOccurrences(plan, programs, date, date)[0]?.p ?? null;
}
