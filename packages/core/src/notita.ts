import type { Program } from "./calendar.ts";
import { parse, ymd } from "./dates.ts";
import { lang, LANGS, t, tIn, type Lang } from "./i18n.ts";
import { movePlanDay, planOccurrences, progIdOn, targetOf, type Plan } from "./plan.ts";
import { programItems } from "./program-data.ts";
import { programNameIn } from "./programs.ts";

type Row = Record<string, unknown>;
interface Note extends Row {
  id: string; title: string; text: string; date?: string | null; endDate?: string | null; task?: unknown[] | null;
  createdAt: string; updatedAt: string; groupId?: string | null;
}
interface Mark extends Row { store: string; id: string; deletedAt: string }
export interface NotitaArchive extends Row {
  app: string; schema: number; rev: number; writtenBy: string;
  notes: Note[]; deleted: Mark[]; groups: (Row & { id: string })[];
  routines: Row[]; checks: Row[]; kinds?: Row[];
}
export interface NotitaInput {
  archive: NotitaArchive; plan: Plan; programs: Program[]; now: number;
  sessions: { date: string; prog?: string | null; end?: number | null }[];
  entries?: { date: string; sets?: unknown[] }[];
  // Bu cihazın son eşitlemede gördüğü not tarihleri (asıl gün → tarih). Tarihi aynı kalan not Notita'da
  // taşınmamıştır: yalnız metni düzenlendi diye bu cihazda (device) yapılan ve henüz yazılmamış kaydırma
  // geri alınmaz. Başka cihazın kaydırması Notita'ya yazılmış olabilir: orada damgalar karşılaştırılır.
  seen?: Record<string, string>;
  device?: string;
}
type Moves = NonNullable<Plan["moves"]>;
export interface NotitaResult {
  archive: NotitaArchive; changed: boolean; moves: Moves;
  stats: { created: number; updated: number; deleted: number; ticked: number };
}

const marker = "— RepTrack";
const idOf = (origin: string) => "reptrack-" + origin;
const originOf = (id: string) => /^reptrack-(\d{4}-\d\d-\d\d)$/.exec(id)?.[1];
const valid = (s: unknown): s is string =>
  typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && ymd(parse(s)) === s;
const ours = (n: Note) => n.repeat == null && !!originOf(n.id);
const ticked = (n: Note) => valid(n.date) && !!n.task?.includes(n.date);
const stamp = (now: number, prev?: string) =>
  new Date(prev ? Math.max(now, Date.parse(prev) + 1) : now).toISOString();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const daysBetween = (a: string, b: string) => Math.round((+parse(b) - +parse(a)) / 86400000);

// Notita moved(): çok günlü kayıtta bitiş de aynı gün farkıyla kayar. false: bu not güvenle yazılamaz.
function movedEnd(n: Note, date: string): unknown {
  const end = n.endDate;
  if (end == null) return end;
  if (!valid(n.date) || !valid(end) || end <= n.date || daysBetween(n.date, end) > 366) return false;
  const d = parse(date);
  d.setDate(d.getDate() + daysBetween(n.date, end));
  const next = ymd(d);
  return valid(next) && next;
}

// Notita reminderAt ve tickFields ile aynı: gün değişince göreli hatırlatma yeniden kurulur, tiklenince susar.
// Elle verilen kesin hatırlatma saati gün değişse de kalır (Notita da kaydırmaz).
function reminder(n: Note, date: string, done: boolean, now: number): Pick<Note, "remindAt" | "remindDone"> | {} {
  const before = n.remindBefore;
  if (before == null) return done && n.remindAt ? { remindDone: true } : {};
  if (!Number.isInteger(before) || (before as number) < -1440 || (before as number) > 40320) return {};
  const start = (n.event as { start?: unknown } | null)?.start;
  const at = new Date(date + "T" + (typeof start === "string" && /^\d\d:\d\d$/.test(start) ? start : "00:00"));
  if (!n.event && (before as number) < 0) at.setMinutes(-(before as number));
  else at.setTime(+at - (before as number) * 60000);
  const remindAt = !done && +at >= now
    ? ymd(at) + "T" + String(at.getHours()).padStart(2, "0") + ":" + String(at.getMinutes()).padStart(2, "0") : null;
  return { remindAt, remindDone: !remindAt };
}

// Notların şimdiki tarihleri (NotitaInput.seen)
export function notitaDates(archive: NotitaArchive) {
  const out: Record<string, string> = {};
  for (const n of archive.notes) if (ours(n) && !ticked(n) && valid(n.date)) out[originOf(n.id)!] = n.date;
  return out;
}

// Satır sonunu da kullanıcıya bırak. İşaret kaldırıldıysa metnin tamamını koru.
function tail(text: string) {
  const m = /(?:^|\r?\n)— RepTrack(?=\r?\n|$)/.exec(text);
  return m ? text.slice(m.index + m[0].length) : null;
}
const removable = (n: Note) => ours(n) && !ticked(n) && !(tail(n.text) ?? n.text).trim();

function fields(p: Program) {
  const lines = programItems(p).map(i =>
    `• ${i.ex} — ${i.sets} × ${i.reps || "–"}`.replace(/[\r\n]+/g, " "));
  return { title: titleIn(p, lang()), text: [...lines, marker].join("\n") };
}
const titleIn = (p: Program, language: Lang) =>
  tIn(language, "programs.workout_title", { name: programNameIn(p, language) });

function newNote(id: string, date: string, groupId: string | null, time: string, done: boolean,
  content: Pick<Note, "title" | "text">): Note {
  return {
    id, createdAt: time, updatedAt: time, kind: "not", ...content, date, groupId, task: done ? [date] : [],
    url: null, source: null, cover: null, score: null, progress: null, review: "", endDate: null,
    repeat: null, location: "", color: null, remindBefore: null, icsUid: null, doneAt: null,
    remindAt: null, remindDone: false, event: null, inbox: false, status: null,
  };
}

type Occ = { origin: string; date: string; p: Program };
function completion(list: Occ[], sessions: NotitaInput["sessions"], sets: Set<string>) {
  const done = new Set<string>();
  // Önce tüm program eşleşmelerini ayır. Aynı seansın setlerini ikinci kez sayma.
  let unmatched = 0;
  for (const s of sessions) {
    const x = list.find(o => o.p.id === s.prog && !done.has(o.origin));
    if (x) done.add(x.origin);
    else unmatched++;
  }
  if (!sessions.length && list.length && sets.has(list[0].date)) unmatched++;
  for (const x of list) if (unmatched && !done.has(x.origin)) {
    done.add(x.origin);
    unmatched--;
  }
  return done;
}

function schedule(input: NotitaInput) {
  const { now, programs, archive } = input;
  const plan = { ...input.plan, moves: { ...input.plan.moves } };
  const today = ymd(new Date(now));
  const offset = (days: number) => {
    const d = parse(today);
    d.setDate(d.getDate() + days);
    return ymd(d);
  };
  const since = offset(-7), until = offset(28);
  const byId = new Map(programs.map(p => [p.id, p]));
  function program(origin: string) {
    if (!valid(origin) || (plan.until && origin > plan.until)) return;
    const id = progIdOn(plan, origin);
    return id ? byId.get(id) : undefined;
  }
  const sessions = new Map<string, NotitaInput["sessions"]>();
  for (const s of input.sessions) if (s.end) {
    if (!sessions.has(s.date)) sessions.set(s.date, []);
    sessions.get(s.date)!.push(s);
  }
  const sets = new Set(input.entries?.filter(e => e.sets?.length).map(e => e.date));
  // Asıl ya da hedef gününde yapılmış antrenman, tiki henüz yazılmamış olsa da Notita'dan taşınmaz.
  function doneAlready(origin: string, p: Program) {
    const target = targetOf(input.plan, origin);
    return [origin, target].some(date => {
      const list: Occ[] = planOccurrences(input.plan, programs, date, date);
      if (date !== target) list.push({ origin, date, p });
      return completion(list, sessions.get(date) ?? [], sets).has(origin);
    });
  }
  const locked = new Set<string>();
  for (const n of archive.notes) {
    const origin = originOf(n.id);
    if (!origin) continue;
    if (!ours(n) || ticked(n) || (valid(n.date) && movedEnd(n, n.date) === false)) { locked.add(origin); continue; }
    const at = Date.parse(n.updatedAt), p = program(origin);
    if (valid(n.date) && p && n.date !== targetOf(plan, origin)
        && !(input.device && plan.moves[origin]?.by === input.device && n.date === input.seen?.[origin])
        && at > (plan.moves[origin]?.at ?? -Infinity) && !doneAlready(origin, p)) {
      movePlanDay(plan, origin, n.date, Math.min(at, now));
    }
  }
  // Bugün dahil yedi gün. Temizlikte tam yedi günlük not hâlâ korunur.
  const recentFrom = offset(-6);
  const recent = planOccurrences(plan, programs, recentFrom, today);
  const occupied = new Set(recent.map(o => o.date));
  const done = new Set(locked);
  for (const date of occupied) {
    for (const origin of completion(recent.filter(o => o.date === date), sessions.get(date) ?? [], sets))
      done.add(origin);
  }
  // Yalnız seans gününden önceki (kaçırılmış) en yakın oluşum. Aynı boş güne yalnız bir oluşum taşı.
  for (const date of [...sessions.keys()].sort()) {
    if (date < recentFrom || date > today || !valid(date) || occupied.has(date)) continue;
    for (const s of sessions.get(date)!) {
      const x = recent.filter(o => o.date < date && o.p.id === s.prog && !done.has(o.origin))
        .sort((a, b) => daysBetween(a.date, date) - daysBetween(b.date, date))[0];
      if (!x) continue;
      movePlanDay(plan, x.origin, date, Math.max(now, (plan.moves[x.origin]?.at ?? -Infinity) + 1));
      done.add(x.origin);
      break;
    }
  }

  // Eski notlar da tamamlanmış olabilir. Uzak tarihler arasında gün gün yürümeyelim.
  const completed = new Map<string, Set<string>>();
  function finished(origin: string, date: string) {
    if (!sets.has(date) && !sessions.has(date)) return false;
    if (!completed.has(date)) completed.set(date, completion(
      planOccurrences(plan, programs, date, date), sessions.get(date) ?? [], sets));
    return completed.get(date)!.has(origin);
  }
  // Plandan çıkmış bir günün notu: o gün plandaki antrenmanlara sayılmayan, bu nota uyan bir antrenman varsa
  // yapılmıştır. Programı bilinen seans yalnız kendi başlığını tikler; silinmiş/gizli program ve seanssız set uyar.
  const claimed = new Map<string, number>();
  function orphanDone(n: Note) {
    const date = n.date!;
    if (date > today) return false;
    const day = sessions.get(date) ?? [];
    const list = planOccurrences(plan, programs, date, date);
    const inPlan = completion(list, day, sets);
    // Daha önce tiklenmiş, plana sayılmayan notlar da o günün antrenmanını kullanmıştır.
    if (!claimed.has(date)) claimed.set(date, archive.notes.filter(x =>
      ours(x) && ticked(x) && x.date === date && !inPlan.has(originOf(x.id)!)).length);
    const used = claimed.get(date)!;
    if ((day.length || (sets.has(date) ? 1 : 0)) <= inPlan.size + used) return false;
    const fits = !day.length || day.some(s => {
      if (list.some(o => o.p.id === s.prog && inPlan.has(o.origin))) return false;
      const p = byId.get(s.prog ?? "");
      return !p || LANGS.some(l => titleIn(p, l) === n.title);
    });
    if (!fits) return false;
    claimed.set(date, used + 1);
    return true;
  }
  return { plan, program, since, finished, orphanDone, upcoming: planOccurrences(plan, programs, today, until) };
}

// clear: bağlantı kapanıyor; yeni not yazılmaz, yapılmamışlar silinir, yapılmış ama tiklenmemişler tiklenir
function reconcile(archive: NotitaArchive, now: number, work?: ReturnType<typeof schedule>, clear = !work): NotitaResult {
  const stats = { created: 0, updated: 0, deleted: 0, ticked: 0 };
  const notes: Note[] = [];
  const marks = new Map(archive.deleted.filter(m => m.store === "notes").map(m => [m.id, m]));
  const deleted = [...archive.deleted];
  const restored = new Set<string>();
  let latest: Note | undefined;
  for (const n of archive.notes) {
    if (!ours(n)) { notes.push(n); continue; }
    if (!latest || Date.parse(n.updatedAt) > Date.parse(latest.updatedAt)) latest = n;
    if (ticked(n) || marks.has(n.id)) { notes.push(n); continue; }
    const origin = originOf(n.id)!;
    const p = work?.program(origin);
    const date = work ? targetOf(work.plan, origin) : origin;
    const done = !!p && !!work?.finished(origin, date);
    if (!p && valid(n.date) && movedEnd(n, n.date) !== false && work?.orphanDone(n)) {
      notes.push({ ...n, task: [n.date], ...reminder(n, n.date, true, now), updatedAt: stamp(now, n.updatedAt) });
      stats.updated++;
      stats.ticked++;
      continue;
    }
    if ((clear || !p || date < work!.since) && !done && removable(n)) {
      deleted.push({ store: "notes", id: n.id, deletedAt: stamp(now, n.updatedAt), by: "reptrack" });
      stats.deleted++;
      continue;
    }
    const endDate = movedEnd(n, date);
    if (!p || endDate === false || (clear && !done)) { notes.push(n); continue; }
    const content = fields(p), suffix = tail(n.text);
    // Başka dildeki cihazın yazdığı aynı başlık korunur; yoksa iki cihaz sürekli yeniden yazar.
    const title = LANGS.some(l => titleIn(p, l) === n.title) ? n.title : content.title;
    const text = suffix === null ? n.text : content.text + suffix;
    const task = done ? [date] : [];
    if (n.date === date && n.title === title && n.text === text && same(n.task, task)) {
      notes.push(n);
      continue;
    }
    notes.push({ ...n, date, ...(n.endDate != null && { endDate: endDate as string }), title, text, task,
      ...((done || n.date !== date) && reminder(n, date, done, now)), updatedAt: stamp(now, n.updatedAt) });
    stats.updated++;
    if (done) stats.ticked++;
  }
  const ids = new Set(archive.notes.map(n => n.id));
  const group = latest?.groupId;
  const groupId = group && archive.groups.some(g => g.id === group) ? group : null;
  for (const { origin, date, p } of clear ? [] : work!.upcoming) {
    const id = idOf(origin), mark = marks.get(id);
    if (ids.has(id) || (mark && mark.by !== "reptrack")) continue;
    if (mark) restored.add(id);
    const done = work!.finished(origin, date);
    notes.push(newNote(id, date, groupId, stamp(now, mark?.deletedAt), done, fields(p)));
    stats.created++;
    if (done) stats.ticked++;
  }
  const changed = !!(stats.created || stats.updated || stats.deleted);
  const result = changed ? { ...archive, notes,
    deleted: deleted.filter(m => m.store !== "notes" || !restored.has(m.id)) } : archive;
  if (changed) assertNotitaSafe(archive, result);
  return { archive: result, changed, moves: work?.plan.moves ?? {}, stats };
}

export function syncNotita(input: NotitaInput): NotitaResult {
  return reconcile(input.archive, input.now, schedule(input));
}

export function clearNotita(archive: NotitaArchive, now: number, input?: Omit<NotitaInput, "archive" | "now">): NotitaResult {
  return reconcile(archive, now, input && schedule({ ...input, archive, now }), true);
}

export class NotitaSafetyError extends Error {}
function check(ok: unknown): asserts ok {
  if (!ok) throw new NotitaSafetyError(t("cloud.err_notita_unsafe"));
}
const iso = (s: string) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s;

function protectedFields({ title, date, task, updatedAt, text, endDate, remindAt, remindDone, ...rest }: Note) {
  const suffix = tail(text);
  return { rest, suffix, unmarked: suffix === null ? text : null };
}

// Hatırlatma yalnız gün değişince ya da tiklenince, yukarıdaki kurala göre değişebilir.
function reminderSafe(n: Note, u: Note) {
  if (same([n.remindAt, n.remindDone], [u.remindAt, u.remindDone])) return true;
  if (n.date === u.date && same(n.task, u.task)) return false;
  if (n.remindBefore == null) return same(n.remindAt, u.remindAt) && u.remindDone === true && ticked(u);
  return u.remindDone === !u.remindAt && (u.remindAt === null || (typeof u.remindAt === "string" && !ticked(u)
    && valid(u.remindAt.slice(0, 10)) && /^T([01]\d|2[0-3]):[0-5]\d$/.test(u.remindAt.slice(10))));
}

// Ham okuma ile yazılacak JSON'u karşılaştır. Silme ve geri alma karşılıklı iz gerektirir.
export function assertNotitaSafe(before: NotitaArchive, after: NotitaArchive): void {
  const { notes, deleted, ...rest } = before;
  const { notes: next, deleted: marks, ...other } = after;
  check(same(rest, other));
  const index = <T extends { id: string }>(rows: T[]) => {
    const map = new Map(rows.map(r => [r.id, r]));
    check(map.size === rows.length);
    return map;
  };
  const old = index(notes), current = index(next);
  const oldMarks = index(deleted.filter(m => m.store === "notes"));
  const newMarks = index(marks.filter(m => m.store === "notes"));
  check(same(deleted.filter(m => m.store !== "notes"), marks.filter(m => m.store !== "notes")));
  for (const m of oldMarks.values()) {
    const kept = newMarks.get(m.id);
    check(kept ? same(m, kept) : m.by === "reptrack" && !old.has(m.id) && current.has(m.id));
  }
  for (const m of newMarks.values()) if (!oldMarks.has(m.id)) {
    check(old.has(m.id) && !current.has(m.id) && m.by === "reptrack" && iso(m.deletedAt));
  }
  for (const n of notes) {
    const updated = current.get(n.id);
    if (!updated) {
      const m = newMarks.get(n.id);
      check(removable(n) && !oldMarks.has(n.id) && m && Date.parse(m.deletedAt) > Date.parse(n.updatedAt));
    } else if (!same(n, updated)) {
      check(ours(n) && !ticked(n) && !oldMarks.has(n.id) && same(protectedFields(n), protectedFields(updated)) && reminderSafe(n, updated));
      check(Date.parse(updated.updatedAt) > Date.parse(n.updatedAt));
      // Bitiş yalnız tarihle birlikte, tam aynı gün farkıyla kayabilir.
      check(same(updated.endDate, movedEnd(n, updated.date as string)));
    }
  }
  for (const n of next) {
    if (same(old.get(n.id), n)) continue;
    check(ours(n) && valid(originOf(n.id)) && valid(n.date) && iso(n.updatedAt)
      && typeof n.title === "string" && typeof n.text === "string"
      && (same(n.task, []) || same(n.task, [n.date])));
    // Notita normalizeEndDate aksi halde alanı düşürür ve Drive arşivi reddeder.
    if (n.endDate != null) check(valid(n.endDate) && n.endDate > n.date
      && daysBetween(n.date, n.endDate) <= 366);
    if (old.has(n.id)) continue;
    const m = oldMarks.get(n.id);
    check(!newMarks.has(n.id) && (!m || Date.parse(n.updatedAt) > Date.parse(m.deletedAt)));
    check(tail(n.text) === "" && (n.groupId === null || before.groups.some(g => g.id === n.groupId)));
    check(same(n, newNote(n.id, n.date, n.groupId ?? null, n.updatedAt, ticked(n), { title: n.title, text: n.text })));
  }
}
