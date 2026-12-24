import { pad, parse, ymd } from "@spor-defteri/core/dates";
import { buildBaseline, progressRows, type Entry } from "@spor-defteri/core/baseline";
import type { Lang } from "@spor-defteri/core/i18n";
import type { State } from "@spor-defteri/core/schema";
import { nameComparer } from "./exerciseSearch";

export const bodyKeys = ["weight", "fat", "waist", "chest", "arm", "thigh", "hip", "reach", "balance"] as const;
export type BodyKey = typeof bodyKeys[number];
export type Measurements = Partial<Record<BodyKey, string>>;

export function measurementPatch(date: string, fields: Measurements) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || ymd(parse(date)) !== date) return null;
  const patch: Partial<Record<BodyKey, number>> = {};
  for (const key of bodyKeys) {
    const raw = fields[key]?.trim();
    if (!raw) continue;
    const n = Number(raw.replace(",", "."));
    if (!/^-?(?:\d+[.,]?\d*|[.,]\d+)$/.test(raw) || !Number.isFinite(n) || (key !== "reach" && n <= 0)) return null;
    patch[key] = n;
  }
  return Object.keys(patch).length ? { date, ...patch } : null;
}

export function saveMeasurement(s: State, patch: NonNullable<ReturnType<typeof measurementPatch>>) {
  const existing = s.body.find(row => row.date === patch.date);
  s.body = existing ? s.body.map(row => row === existing ? { ...row, ...patch } : row) : [...s.body, patch];
}

/** Gün, ay, yıl kutularından YYYY-AA-GG. Üçü de boşsa "", geçersiz ya da gelecekteki tarihse null. */
export function birthDate(d: string, m: string, y: string, today: string) {
  if (!d && !m && !y) return "";
  if (!/^\d{1,2}$/.test(d) || !/^\d{1,2}$/.test(m) || !/^\d{4}$/.test(y) || Number(y) < 1900) return null;
  const date = y + "-" + pad(m) + "-" + pad(d);
  return ymd(parse(date)) === date && date <= today ? date : null;
}

/** Yaş doğum tarihinden hesaplanır; tarih yoksa eskiden elle yazılmış yaş gösterilir. */
export function ageOf(profile: { birth?: string; age?: string | number }, today: string) {
  const [y, m, d] = (profile.birth || "").split("-").map(Number);
  if (!y || !m || !d) return String(profile.age ?? "");
  const [ty, tm, td] = today.split("-").map(Number);
  return String(ty - y - (tm < m || (tm === m && td < d) ? 1 : 0));
}

export function toggle<T>(list: T[], item: T) {
  return list.includes(item) ? list.filter(x => x !== item) : [...list, item];
}

export function baselinePatch(s: State, row: Parameters<typeof buildBaseline>[0][number], day: string) {
  const patch = buildBaseline([row], s.baseline, day);
  if (!Object.hasOwn(patch, row.ex)) return false;
  s.baseline = { ...s.baseline, ...patch };
  return true;
}

export function baselineProgress(s: State, lang: Lang) {
  // Tek hareketle çağırınca core'daki localeCompare çalışmaz. Girdileri bir kez grupla.
  const byName = new Map<string, Entry[]>();
  for (const entry of s.entries as Entry[]) {
    if (!Object.hasOwn(s.baseline, entry.ex)) continue;
    const list = byName.get(entry.ex) ?? [];
    list.push(entry);
    byName.set(entry.ex, list);
  }
  return Object.keys(s.baseline).sort(nameComparer(lang)).flatMap(ex =>
    progressRows({ [ex]: s.baseline[ex] }, byName.get(ex) ?? []));
}
