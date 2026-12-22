import { beginnerVolumePlan } from "@spor-defteri/core/beginner-volume";
import { ymd } from "@spor-defteri/core/dates";
import { LIB, YOGA } from "@spor-defteri/core/library";
import { resolveStaleLive } from "@spor-defteri/core/live-timeout";
import { resolveExerciseName } from "@spor-defteri/core/names";
import { exerciseRestSeconds } from "@spor-defteri/core/rest";
import {
  mergeStates,
  stampChanges,
  withDefaults,
  type MergeStats,
  type Snapshot,
  type State,
  type Stamped,
} from "@spor-defteri/core/schema";
import { entryBaseline, sessionEntries, targetSets } from "@spor-defteri/core/session-load";
import { validateImportPayload } from "@spor-defteri/core/storage";
import { e1rm, work, type WorkSet } from "@spor-defteri/core/training";
import { sportGroup } from "@spor-defteri/core/yoga";

let idSeq = 0;
export function makeId(now: number): string {
  idSeq = (idSeq + 1) % 46656;
  return now.toString(36) + idSeq.toString(36).padStart(3, "0") + Math.random().toString(36).slice(2, 6);
}

const KNOWN_LIB_EXERCISES = new Set(Object.values(LIB).flat());
const YOGA_EXERCISES = new Set(LIB[YOGA] || []);

const LIB_GROUPS = new Map<string, string>();
for (const [group, names] of Object.entries(LIB)) {
  for (const name of names) if (!LIB_GROUPS.has(name)) LIB_GROUPS.set(name, group);
}

/** Web groupOf karşılığı: kütüphane grubu, yoksa özel hareketin grubu, yoksa "Diğer". */
export function exerciseGroup(state: State, name: string): string {
  const resolved = resolveExerciseName(name);
  return LIB_GROUPS.get(resolved) ?? state.custom.find(c => c.name === resolved)?.group ?? "Diğer";
}

// Web volumePlan (apps/web/src/app/beginner-volume.js): yeni başlayanın kabul ettiği set azaltması uygulanır.
function volumeItems(state: State, program: any, now: number): any[] {
  return beginnerVolumePlan<any>({
    program,
    sessions: state.sessions as any,
    profile: state.profile,
    trainingDates: state.entries
      .filter(e => sportGroup(exerciseGroup(state, e.ex)) && e.sets?.some((s: any) => s.t !== "w"))
      .map(e => e.date),
    today: ymd(new Date(now)),
    decisions: state.prefs?.beginnerVolume,
  }).items;
}

function isKnownExercise(state: State, name: string): boolean {
  if (KNOWN_LIB_EXERCISES.has(name)) return true;
  if (KNOWN_LIB_EXERCISES.has(resolveExerciseName(name))) return true;
  return state.custom.some(c => c.name === name);
}

function ensureCustomExercise(state: State, name: string): void {
  if (!name || isKnownExercise(state, name)) return;
  state.custom.push({ name, group: "Diğer" });
}

function isYogaExercise(state: State, name: string): boolean {
  if (YOGA_EXERCISES.has(name) || YOGA_EXERCISES.has(resolveExerciseName(name))) return true;
  return state.custom.some(c => c.name === name && c.group === YOGA);
}

function bestEstimated1RM(state: State, ex: string): number {
  let best = 0;
  for (const e of state.entries) {
    if (e.ex !== ex || !Array.isArray(e.sets)) continue;
    for (const s of work(e.sets as WorkSet[])) {
      const w = Number(s.w) || 0;
      const r = Number(s.r) || 0;
      if (w > 0 && r > 0) {
        const est = e1rm(w, r);
        if (est > best) best = est;
      }
    }
  }
  return best;
}

export interface LiveItem {
  ex: string;
  sets: number;
  reps?: string;
  ss?: string;
  done?: number;
}

export interface LiveSession {
  sessionId: string;
  entryBase: Record<string, number>;
  start: number;
  lastActivity: number;
  lastSetAt?: number;
  date: string;
  prog: string | null;
  items: LiveItem[];
  idx: number;
  prs: number;
}

export interface ManualSetInput {
  date: string;
  ex: string;
  w?: number;
  r?: number;
  sec?: number;
  rir?: number | null;
  t?: string;
  note?: string;
}

export interface LiveSetInput {
  ex: string;
  w?: number;
  r?: number;
  sec?: number;
  rir?: number | null;
  t?: string;
}

function buildWorkSet(input: {
  w?: number;
  r?: number;
  sec?: number;
  rir?: number | null;
  t?: string;
  sid?: string;
}): WorkSet {
  const set: WorkSet =
    input.sec != null
      ? { w: input.w ?? 0, sec: input.sec, r: 0 }
      : { w: input.w ?? 0, r: input.r ?? 0 };
  if (input.rir != null) set.rir = input.rir;
  if (input.t) set.t = input.t;
  if (input.sid) set.sid = input.sid;
  return set;
}

function liveWorkDone(state: State, live: LiveSession, ex: string): number {
  return sessionEntries(state.entries as any, live)
    .filter(e => e.ex === ex)
    .reduce((n, e) => n + e.sets, 0);
}

/**
 * 1. Manuel set ekler: date + ex eşleşen entry varsa ona ekler, yoksa yeni entry oluşturur.
 * Bilinmeyen hareketse state.custom'a ekler.
 */
export function addManualSet(
  state: State,
  input: ManualSetInput,
  now = Date.now(),
): Stamped | null {
  const exName = String(input.ex || "").trim();
  const date = String(input.date || "").trim();
  if (!exName || !date) return null;

  ensureCustomExercise(state, exName);
  const set = buildWorkSet(input);

  let entry = state.entries.find(e => e.date === date && e.ex === exName);
  if (entry) {
    if (!Array.isArray(entry.sets)) entry.sets = [];
    entry.sets.push(set);
    if (input.note !== undefined) {
      const trimmed = input.note.trim();
      if (trimmed) entry.note = trimmed;
      else delete entry.note;
    }
  } else {
    entry = {
      id: makeId(now),
      ts: now,
      date,
      ex: exName,
      sets: [set],
    };
    if (input.note && input.note.trim()) {
      entry.note = input.note.trim();
    }
    state.entries.push(entry);
  }
  return entry;
}

/**
 * 2. Bir entry içindeki seti siler; sets boşalırsa entry'yi tamamen kaldırır.
 */
export function deleteEntrySet(state: State, entryId: string, setIndex: number): boolean {
  const entryIdx = state.entries.findIndex(e => e.id === entryId);
  if (entryIdx < 0) return false;
  const entry = state.entries[entryIdx];
  if (!Array.isArray(entry.sets) || setIndex < 0 || setIndex >= entry.sets.length) {
    return false;
  }
  entry.sets.splice(setIndex, 1);
  if (entry.sets.length === 0) {
    state.entries.splice(entryIdx, 1);
  }
  return true;
}

/**
 * 3. Canlı antrenman başlatır (web live.js ile birebir uyumlu).
 */
export function startLiveSession(
  state: State,
  progId: string | null,
  now = Date.now(),
): LiveSession {
  if (state.live) {
    return state.live as LiveSession;
  }
  const prog = progId ? state.programs.find(p => p.id === progId) : null;
  const items: LiveItem[] =
    prog && Array.isArray(prog.items)
      ? volumeItems(state, prog, now).map((it: any) => ({
          ex: String(it.ex),
          sets: targetSets(it),
          reps: it.reps != null ? String(it.reps) : "",
          ...(it.ss ? { ss: String(it.ss) } : {}),
        }))
      : [];

  const live: LiveSession = {
    sessionId: makeId(now),
    entryBase: entryBaseline(state.entries as any),
    start: now,
    lastActivity: now,
    date: ymd(new Date(now)),
    prog: prog ? String(prog.id) : null,
    items,
    idx: 0,
    prs: 0,
  };

  const firstOpen = items.findIndex(it => liveWorkDone(state, live, it.ex) < targetSets(it));
  live.idx = Math.max(0, firstOpen);

  state.live = live;
  state.active = prog ? String(prog.id) : null;
  return live;
}

/**
 * 4. Canlı antrenmana hareket ekler ve idx'i ona alır.
 */
export function addExerciseToLive(
  state: State,
  ex: string,
  targetSetsCount = 3,
): number | null {
  const live = state.live as LiveSession | null;
  if (!live) return null;
  const exName = String(ex || "").trim();
  if (!exName) return null;

  ensureCustomExercise(state, exName);
  const items = (live.items ||= []);
  const existingIdx = items.findIndex(it => it.ex === exName);
  if (existingIdx >= 0) {
    live.idx = existingIdx;
    return existingIdx;
  }

  const safeSets = Number.isFinite(targetSetsCount) && targetSetsCount > 0 ? Math.round(targetSetsCount) : 3;
  items.push({ ex: exName, sets: safeSets, reps: "" });
  live.idx = items.length - 1;
  return live.idx;
}

export interface CompleteLiveSetResult {
  ok: boolean;
  entry: Stamped | null;
  set: WorkSet | null;
  restSeconds: number;
}

/**
 * 5. Canlı antrenmanda set tamamlar, entries'e yazar, live.items'ı günceller ve dinlenme süresini döndürür.
 */
export function completeLiveSet(
  state: State,
  input: LiveSetInput,
  now = Date.now(),
): CompleteLiveSetResult {
  const live = state.live as LiveSession | null;
  if (!live) return { ok: false, entry: null, set: null, restSeconds: 0 };

  const exName = String(input.ex || "").trim();
  if (!exName) return { ok: false, entry: null, set: null, restSeconds: 0 };

  ensureCustomExercise(state, exName);
  live.lastSetAt = now;
  live.lastActivity = now;

  const set = buildWorkSet({ ...input, sid: live.sessionId });

  let entry = state.entries.find(e => e.date === live.date && e.ex === exName);
  if (entry) {
    if (!Array.isArray(entry.sets)) entry.sets = [];
    entry.sets.push(set);
    entry.ts = now;
  } else {
    entry = {
      id: makeId(now),
      ts: now,
      date: live.date,
      ex: exName,
      sets: [set],
    };
    state.entries.push(entry);
  }

  const items = (live.items ||= []);
  let itemIdx = items.findIndex(it => it.ex === exName);
  if (itemIdx < 0) {
    items.push({ ex: exName, sets: 3, reps: "" });
    itemIdx = items.length - 1;
  }
  const item = items[itemIdx];
  item.done = liveWorkDone(state, live, exName);

  const warm = set.t === "w";
  let restSeconds = 0;
  if (!warm) {
    const yoga = isYogaExercise(state, exName);
    const pref = state.exPrefs?.[exName]?.rest;
    restSeconds = exerciseRestSeconds(
      {
        ex: exName,
        yoga,
        targetReps: item.reps,
        lastSet: set,
        estimated1RM: bestEstimated1RM(state, exName),
      },
      typeof state.rest === "number" ? state.rest : 90,
      state.restAuto !== false,
      typeof pref === "number" ? pref : undefined,
    );
  }

  return { ok: true, entry, set, restSeconds };
}

export interface FinishLiveResult {
  finished: boolean;
  session: Stamped | null;
}

/**
 * 6. Canlı antrenmanı bitirir; o günde/oturumda set varsa state.sessions'a ekler.
 */
export function finishLiveSession(state: State, now = Date.now()): FinishLiveResult {
  const live = state.live as LiveSession | null;
  if (!live) return { finished: false, session: null };

  const hasSessionSets =
    live.items.some(it => (it.done ?? 0) > 0) ||
    state.entries.some(
      e =>
        e.date === live.date &&
        Array.isArray(e.sets) &&
        e.sets.some((s: any) => s && s.sid === live.sessionId),
    );
  let session: Stamped | null = null;
  if (hasSessionSets) {
    session = {
      id: makeId(now),
      date: live.date,
      start: live.start,
      end: Math.max(now, live.start + 60_000),
      prog: live.prog || null,
    };
    state.sessions.push(session);
  }

  state.live = null;
  state.active = null;
  return { finished: true, session };
}

export interface StaleCheckResult {
  resolved: boolean;
  hadSets: boolean;
  durationMs?: number;
}

/**
 * 7. 2 saatlik hareketsizlik kontrolü (resolveStaleLive).
 */
export function applyStaleCheck(state: State, now = Date.now()): StaleCheckResult {
  const live = state.live as LiveSession | null;
  if (!live) return { resolved: false, hadSets: false };

  const result = resolveStaleLive(live, state.entries as any, now);
  if (!result) return { resolved: false, hadSets: false };

  if (result.hasSets) {
    state.sessions.push({
      id: makeId(now),
      date: live.date,
      start: live.start,
      end: result.end,
      prog: live.prog || null,
    });
  }

  state.live = null;
  state.active = null;
  return { resolved: true, hadSets: result.hasSets, durationMs: result.durationMs };
}

/**
 * 8. Kayıtlı bir seansın süresini dakika cinsinden günceller (1..720 dk).
 */
export function updateSessionDuration(
  state: State,
  sessionId: string,
  minutes: number,
): boolean {
  if (typeof minutes !== "number" || !Number.isFinite(minutes)) return false;
  const mins = Math.round(minutes);
  if (mins < 1 || mins > 720) return false;

  const session = state.sessions.find(s => s.id === sessionId);
  if (!session || typeof session.start !== "number") return false;

  session.end = session.start + mins * 60_000;
  return true;
}

/**
 * 9. Yalnızca state.sessions kaydını siler; state.entries kesinlikle korunur!
 */
export function deleteSessionDuration(state: State, sessionId: string): boolean {
  const idx = state.sessions.findIndex(s => s.id === sessionId);
  if (idx < 0) return false;
  state.sessions.splice(idx, 1);
  return true;
}

export interface BackupPayload {
  filename: string;
  json: string;
  data: Record<string, unknown>;
}

/**
 * 10. JSON yedek yükünü ve dosya adını üretir (draft ve live dışarıda bırakılır).
 */
export function buildBackupPayload(state: State, now = Date.now()): BackupPayload {
  state.lastBackup = now;
  const { draft: _draft, live: _live, ...data } = state;
  return {
    filename: `reptrack-yedek-${ymd(new Date(now))}.json`,
    json: JSON.stringify(data, null, 1),
    data,
  };
}

export type BackupImportResult =
  | { ok: true; state: State; stats?: MergeStats }
  | { ok: false; error: string };

/**
 * 11. JSON yedek içe aktarma (merge veya replace).
 */
export function applyBackupImport(
  state: State,
  rawJson: string,
  mode: "merge" | "replace",
  snapshot: Snapshot | null,
  now = Date.now(),
): BackupImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: "Invalid JSON." };
  }

  const validation = validateImportPayload(parsed);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  if (mode === "merge") {
    stampChanges(state, snapshot, now);
    const { state: merged, stats } = mergeStates(state, parsed);
    merged.lastBackup = now;
    return { ok: true, state: merged, stats };
  }

  const next: State = {
    ...withDefaults(parsed),
    deviceId: state.deviceId,
    active: null,
    live: null,
    draft: null,
    lastBackup: now,
  };
  return { ok: true, state: next };
}
