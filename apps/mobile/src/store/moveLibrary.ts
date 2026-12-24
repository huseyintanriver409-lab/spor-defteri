import { fmtNum, searchFold, t, type Lang } from "@spor-defteri/core/i18n";
import { groupLabel, YOGA } from "@spor-defteri/core/library";
import { MUSCLES, muscleSearchText, rankForMuscle, SESSION_TIERS, sessionLoad, weightsOf,
  type Level, type Ranked } from "@spor-defteri/core/musclemap";
import { exerciseSearchText } from "@spor-defteri/core/names";
import type { State } from "@spor-defteri/core/schema";
import type { ExerciseMeta } from "./exerciseMuscles";
import { ALL_GROUP, nameComparer } from "./exerciseSearch";

export function muscleParams(m?: string | string[], alts?: string | string[]) {
  const first = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value) ?? "";
  return [...new Set([first(m), ...first(alts).split(",")].map(x => x.trim().normalize("NFC"))
    .filter(x => MUSCLES.includes(x)))];
}

export function moveIndex(meta: ExerciseMeta, lang: Lang) {
  const compare = nameComparer(lang);
  const visible = new Set(meta.discoverableEx().map(e => e.name));
  const muscles = new Map(MUSCLES.map(m => [m, muscleSearchText(m)]));
  const rows = meta.allEx().filter(e => meta.groupShown(e.group)).map(({ name, group }) => {
    const targets = Object.entries(weightsOf(meta.musclesOf(name)))
      .filter(([, w]) => w > 0).map(([m]) => muscles.get(m));
    const search = searchFold([name, exerciseSearchText(name), group, groupLabel(group), ...targets].join(" "));
    return { name, group, search, visible: visible.has(name) };
  });
  const groups = [ALL_GROUP, ...new Set(rows.map(e => e.group))];
  return { groups, rows: rows.sort((a, b) => compare(a.name, b.name)) };
}

export function matchingMoves(index: ReturnType<typeof moveIndex>, query: string, group: string) {
  const tokens = searchFold(query).split(/\s+/).filter(Boolean);
  const matches = index.rows.filter(e => (group === ALL_GROUP || e.group === group)
    && tokens.every(token => e.search.includes(token)));
  const rows = matches.filter(e => e.visible);
  return { rows, equipmentHidden: matches.length > rows.length };
}

export function rankedMoves(m: string, state: State, meta: ExerciseMeta) {
  if (!MUSCLES.includes(m)) return [];
  const counts: Record<string, number> = Object.create(null);
  for (const { ex } of state.entries) counts[ex] = (counts[ex] ?? 0) + 1;
  const names = meta.discoverableEx().filter(e => e.group !== YOGA).map(e => e.name);
  return rankForMuscle(m, names, meta.musclesOf, counts);
}

export function moveLoad(name: string, sets: number, meta: ExerciseMeta) {
  const load = sessionLoad([{ ex: name, sets }], meta.musclesOf);
  const keys = Object.keys(load);
  const tiers = Object.fromEntries(keys.map(m => [m, "g-" + load[m].tier]));
  const legend = SESSION_TIERS.slice().reverse().map(([id, label]) => ({
    color: "g-" + id, label, muscles: keys.filter(m => load[m].tier === id),
  })).filter(row => row.muscles.length);
  return { tiers, legend };
}

export const levelKeys: Record<Level, string> = {
  güçlü: "bodymap.lv_strong", orta: "bodymap.lv_mid", zayıf: "bodymap.lv_weak", yok: "bodymap.lv_none",
};

export function rankText(row: Ranked) {
  const label = row.level ? t("bodymap.evidence_prefix") + t(levelKeys[row.level])
    : t(row.kind === "ana" ? "bodymap.main_muscle" : "bodymap.assist");
  // Tam pay (1 set = 1 set) söylenmez, web'deki gibi.
  return row.w >= 0.999 ? label : label + " · " + t("bodymap.share_this", { n: fmtNum(row.w, { maximumFractionDigits: 2 }) });
}
