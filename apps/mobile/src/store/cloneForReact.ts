import type { State } from "@spor-defteri/core/schema";
import type { LiveSession } from "./f1Actions";

/** Aksiyonlar state'i yerinde değiştirir; React'in farkı görmesi için yeni referanslar üretir. */
export function cloneForReact(next: State): State {
  const liveRaw = next.live as (LiveSession & Record<string, unknown>) | null;
  return {
    ...next,
    entries: Array.isArray(next.entries)
      ? next.entries.map(e => ({
          ...e,
          sets: Array.isArray(e.sets) ? [...e.sets] : [],
        }))
      : [],
    sessions: Array.isArray(next.sessions) ? [...next.sessions] : [],
    programs: Array.isArray(next.programs) ? [...next.programs] : [],
    custom: Array.isArray(next.custom) ? [...next.custom] : [],
    favs: Array.isArray(next.favs) ? [...next.favs] : [],
    live: liveRaw
      ? {
          ...liveRaw,
          items: Array.isArray(liveRaw.items) ? [...liveRaw.items] : [],
        }
      : null,
  };
}
