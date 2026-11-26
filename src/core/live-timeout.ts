import { work } from "./training.ts";

export const LIVE_IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000;
export const LIVE_END_BUFFER_MS = 5 * 60 * 1000;
export const MAX_REASONABLE_SESSION_MS = 6 * 60 * 60 * 1000;
type Live = { start: number; date: string; lastActivity?: number; lastSetAt?: number; sessionId?: string; entryBase?: Record<string, number>; quickBase?: Record<string, number> };
type Entry = { id: string; date: string; ex: string; ts?: number; sets: { sid?: string; t?: string }[] };
function relevantEntries(live: Live, entries: Entry[]) {
  return entries.filter(e => e.date === live.date).map(e => ({ ...e, sets: live.sessionId
    ? e.sets.filter(s => s.sid === live.sessionId)
    : live.entryBase ? e.sets.slice(live.entryBase[e.id] ?? 0)
    : work(e.sets).slice(live.quickBase?.[e.ex] ?? 0) })).filter(e => e.sets.length > 0);
}
function latestTs(live: Live, entries: Entry[], bounded = false): number | undefined {
  const times = relevantEntries(live, entries).map(e => e.ts).filter((ts): ts is number =>
    ts != null && ts >= live.start && (!bounded || ts - live.start < MAX_REASONABLE_SESSION_MS));
  return times.length ? Math.max(...times) : undefined;
}
export function isLiveStale(live: Live, entries: Entry[], now: number): boolean {
  return now - (live.lastActivity ?? live.lastSetAt ?? latestTs(live, entries) ?? live.start) >= LIVE_IDLE_TIMEOUT_MS;
}
export function computeAutoEndTime(live: Live, entries: Entry[], now: number): number {
  const lastSet = live.lastSetAt != null && live.lastSetAt >= live.start ? live.lastSetAt : latestTs(live, entries, true);
  if (lastSet != null) return Math.min(now, Math.max(live.start + 60_000, lastSet + LIVE_END_BUFFER_MS));
  const totalSets = relevantEntries(live, entries).reduce((n, e) => n + e.sets.length, 0);
  return Math.min(now, live.start + Math.min(180, Math.max(5, Math.round(totalSets * 3.5))) * 60_000);
}
export function resolveStaleLive(live: Live, entries: Entry[], now: number) {
  if (!isLiveStale(live, entries, now)) return null;
  const end = computeAutoEndTime(live, entries, now);
  return { hasSets: relevantEntries(live, entries).length > 0, end, durationMs: end - live.start };
}
