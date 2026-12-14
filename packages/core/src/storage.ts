/* Platformdan bağımsız kalıcı depolama katmanı (web localStorage, React Native AsyncStorage/MMKV, test bellek deposu).
   Yüklemede her zaman withDefaults + takeSnapshot, kaydetmeden önce her zaman stampChanges sırasını korur. */
import { DEFAULTS, SCHEMA, stampChanges, takeSnapshot, withDefaults, type Snapshot, type State } from "./schema.ts";

const makeDeviceId = (): string =>
  "d-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const STORAGE_KEY = "sporDefteri.v1";

export interface KeyValueStore {
  get(key: string): string | null | Promise<string | null>;
  set(key: string, value: string): void | Promise<void>;
  remove(key: string): void | Promise<void>;
}

export interface LoadAppStateResult {
  state: State;
  snapshot: Snapshot;
  found: boolean;
}

export async function loadAppState(store: KeyValueStore, key = STORAGE_KEY): Promise<LoadAppStateResult> {
  const raw = await store.get(key);
  if (!raw) {
    const state = DEFAULTS();
    if (!state.deviceId) state.deviceId = makeDeviceId();
    return { state, snapshot: takeSnapshot(state), found: false };
  }
  const parsed: unknown = JSON.parse(raw);
  const state = withDefaults(parsed);
  if (!state.deviceId) state.deviceId = makeDeviceId();
  return { state, snapshot: takeSnapshot(state), found: true };
}

export async function saveAppState(
  store: KeyValueStore,
  state: State,
  snapshot: Snapshot | null,
  options: { key?: string; now?: number } = {},
): Promise<Snapshot> {
  const nextSnapshot = stampChanges(state, snapshot, options.now);
  await store.set(options.key ?? STORAGE_KEY, JSON.stringify(state));
  return nextSnapshot;
}

export type ImportValidationResult =
  | { ok: true; state: State }
  | { ok: false; error: string };

const ARRAY_FIELDS = ["entries", "programs", "sessions", "body", "custom", "deleted", "favs", "plates"] as const;
const OBJECT_FIELDS = ["profile", "plan", "prefs", "gcal", "exNotes", "exMuscles", "exMusclesU", "exPrefs", "baseline"] as const;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function validateImportPayload(raw: unknown): ImportValidationResult {
  if (!isPlainObject(raw)) {
    return { ok: false, error: "Payload must be a JSON object." };
  }
  if ("v" in raw && raw.v !== undefined) {
    if (typeof raw.v !== "number" || !Number.isInteger(raw.v) || raw.v < 1 || raw.v > SCHEMA) {
      return { ok: false, error: `Unsupported schema version: ${String(raw.v)} (expected 1..${SCHEMA}).` };
    }
  } else {
    const hasKnownField = [...ARRAY_FIELDS, ...OBJECT_FIELDS].some(f => f in raw);
    if (!hasKnownField) {
      return { ok: false, error: "Payload does not contain any recognized Spor Defteri fields." };
    }
  }
  for (const field of ARRAY_FIELDS) {
    if (field in raw && raw[field] !== undefined && !Array.isArray(raw[field])) {
      return { ok: false, error: `Field "${field}" must be an array.` };
    }
  }
  for (const field of OBJECT_FIELDS) {
    if (field in raw && raw[field] !== undefined && !isPlainObject(raw[field])) {
      return { ok: false, error: `Field "${field}" must be an object.` };
    }
  }
  return { ok: true, state: withDefaults(raw) };
}
