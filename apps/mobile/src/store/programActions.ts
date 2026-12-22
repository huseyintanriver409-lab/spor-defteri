/* Program oluşturma/düzenleme aksiyonları (React'e bağımlı değil).
   Yazılan JSON web ile aynıdır: apps/web/src/app/programs.js (#pSave, data-pcopy, data-pdel) ve presets.js (applyProgram).
   Aksiyonlar state'i yerinde değiştirir; React farkı görsün diye değişen program ve plan yeni nesne olur. */
import { plannedOn } from "@spor-defteri/core/calendar";
import { ymd } from "@spor-defteri/core/dates";
import { t } from "@spor-defteri/core/i18n";
import { LIB } from "@spor-defteri/core/library";
import { dropProgram, isRot, startRotation, type Plan } from "@spor-defteri/core/plan";
import { programItems } from "@spor-defteri/core/program-data";
import {
  presetSessionIndex,
  presetSessionName,
  programById,
  programName,
  weeklyPlan,
  type NamedProgram,
  type ProgramDef,
} from "@spor-defteri/core/programs";
import type { Stamped, State } from "@spor-defteri/core/schema";
import { programVisible } from "@spor-defteri/core/yoga";
import { exerciseGroup, makeId } from "./f1Actions";

export interface ProgramDraftItem {
  ex: string;
  sets: number | string;
  reps?: string;
  ss?: boolean | string;
}

export interface SaveProgramInput {
  id?: string | null;
  name: string;
  items: ProgramDraftItem[];
}

export type SaveProgramError = "name_req" | "ex_req" | "not_found";

export type SaveProgramResult =
  | { ok: true; id: string; created: boolean }
  | { ok: false; error: SaveProgramError };

export interface DeletedProgram {
  program: Stamped;
  index: number;
  plan: Plan;
  wasActive: boolean;
}

export interface ApplyPresetResult {
  /** Seans sırasıyla program kimlikleri (var olanlar dahil). */
  ids: string[];
  /** Bu çağrıda yeni eklenen program kimlikleri. */
  added: string[];
  placed: boolean;
}

export interface PresetPlanDay {
  code: string;
  sessionIndex: number;
  /** Tek seanslı programda null (ekran kendi "Antrenman" metnini yazar). */
  sessionName: string | null;
}

export interface PresetPlanSummary {
  rotates: boolean;
  /** Sırayla dönen planda [bu hafta, gelecek hafta], sabit planda tek hafta. */
  weeks: PresetPlanDay[][];
}

const LIB_NAMES = new Set(Object.values(LIB).flat());

const clonePlan = (plan: unknown): Plan => JSON.parse(JSON.stringify(plan)) as Plan;

/** Web #pSave: trim, boş hareket atılır, set en az 1 tam sayı, ss yalnız true ise ve ilk öğede yok. */
export function saveProgram(state: State, input: SaveProgramInput, now = Date.now()): SaveProgramResult {
  const name = String(input.name ?? "").trim();
  const items = input.items
    .map(d => ({
      ex: String(d.ex ?? "").trim(),
      sets: Math.max(1, parseInt(String(d.sets), 10) || 1),
      reps: String(d.reps ?? "").trim(),
      ...(d.ss ? { ss: true } : {}),
    }))
    .filter(i => i.ex)
    .map((i, k) => {
      if (k === 0) delete i.ss;
      return i;
    });
  if (!name) return { ok: false, error: "name_req" };
  if (!items.length) return { ok: false, error: "ex_req" };

  const index = input.id ? state.programs.findIndex(p => p.id === input.id) : -1;
  if (input.id && index < 0) return { ok: false, error: "not_found" };

  for (const i of items) {
    if (!LIB_NAMES.has(i.ex) && !state.custom.some(c => c.name === i.ex)) {
      state.custom.push({ name: i.ex, group: "Diğer" });
    }
  }

  if (index >= 0) {
    const prev = state.programs[index];
    state.programs[index] = {
      ...prev,
      name,
      items,
      customName: !!prev.customName || name !== programName(prev as unknown as NamedProgram),
    };
    return { ok: true, id: String(prev.id), created: false };
  }
  const id = makeId(now);
  state.programs.push({ id, name, selectedDate: ymd(new Date(now)), items });
  return { ok: true, id, created: true };
}

export function copyProgram(state: State, id: string, now = Date.now()): Stamped | null {
  const source = state.programs.find(p => p.id === id);
  if (!source) return null;
  const copy: Stamped = {
    id: makeId(now),
    selectedDate: ymd(new Date(now)),
    name: t("programs.copy_name", { name: programName(source as unknown as NamedProgram) }),
    items: programItems(source as { items?: any[] }).map(i => ({ ...i })),
  };
  state.programs.push(copy);
  return copy;
}

export function isProgramInPlan(state: State, id: string): boolean {
  const plan = state.plan as Plan;
  return (
    Object.values(plan.days).some(d => d.prog === id) || (isRot(plan) && plan.rot!.includes(id))
  );
}

export function deleteProgram(state: State, id: string, now = Date.now()): DeletedProgram | null {
  const index = state.programs.findIndex(p => p.id === id);
  if (index < 0) return null;
  const program = state.programs[index];
  const undo: DeletedProgram = {
    program,
    index,
    plan: clonePlan(state.plan),
    wasActive: state.active === id,
  };
  state.programs.splice(index, 1);
  if (undo.wasActive) state.active = null;
  const plan = clonePlan(state.plan);
  dropProgram(plan, id, new Date(now));
  state.plan = plan;
  return undo;
}

/** Silmeyi geri alır: program eski sırasına, plan silmeden önceki haline döner (web'deki "Geri al"). */
export function restoreProgram(state: State, deleted: DeletedProgram): boolean {
  if (state.programs.some(p => p.id === deleted.program.id)) return false;
  state.programs.splice(deleted.index, 0, deleted.program);
  state.plan = clonePlan(deleted.plan);
  if (deleted.wasActive) state.active = deleted.program.id;
  return true;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

const hasTruthySs = (x: unknown): boolean => isRecord(x) && Boolean(x.ss);

function setSs<T>(item: T, want: boolean): T {
  if (!isRecord(item)) return item;
  if (want) {
    if (item.ss === true) return item;
    return { ...item, ss: true };
  }
  if (!item.ss) return item;
  const copy = { ...item };
  delete copy.ss;
  return copy as T;
}

function splitGroups<T>(items: readonly T[], index: number): { groups: T[][]; groupIndex: number; offset: number } {
  const groups: T[][] = [];
  let groupIndex = -1;
  let offset = -1;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (i > 0 && hasTruthySs(item)) groups[groups.length - 1].push(item);
    else groups.push([item]);
    if (i === index) {
      groupIndex = groups.length - 1;
      offset = groups[groupIndex].length - 1;
    }
  }
  return { groups, groupIndex, offset };
}

function flattenGroups<T>(groups: readonly (readonly T[])[]): T[] {
  const out: T[] = [];
  for (const group of groups) {
    for (let j = 0; j < group.length; j++) out.push(setSs(group[j], j > 0));
  }
  return out;
}

/** Taslak hareket listesinde bir öğeyi süperset gruplarını koruyarak yukarı (-1) ya da aşağı (1) taşır; yeni liste döndürür. */
export function moveProgramItem<T>(items: readonly T[], index: number, delta: -1 | 1): T[] {
  if (
    index < 0 ||
    index >= items.length ||
    (index === 0 && delta === -1) ||
    (index === items.length - 1 && delta === 1)
  ) {
    return [...items];
  }
  const { groups, groupIndex, offset } = splitGroups(items, index);
  const group = groups[groupIndex];
  const nextOffset = offset + delta;

  if (nextOffset >= 0 && nextOffset < group.length) {
    // Aynı grup içinde taşıma: yalnızca sıra değişir.
    [group[offset], group[nextOffset]] = [group[nextOffset], group[offset]];
  } else if (group.length > 1) {
    // Grubun kenarındaki üye dışarı taşınıyor: gruptan çıkıp komşu birimi atlar.
    const [moved] = group.splice(offset, 1);
    const insertAt = delta === -1 ? groupIndex - 1 : groupIndex + 2;
    groups.splice(insertAt, 0, [moved]);
  } else {
    // Tek başına öğe komşu birimi (tek ya da grup) bütün olarak atlar.
    const neighbor = groupIndex + delta;
    [groups[groupIndex], groups[neighbor]] = [groups[neighbor], groups[groupIndex]];
  }

  return flattenGroups(groups);
}

/** Taslak hareket listesinden bir öğeyi süperset gruplarını bozmadan çıkarır; yeni liste döndürür. */
export function removeProgramItem<T>(items: readonly T[], index: number): T[] {
  if (index < 0 || index >= items.length) return [...items];
  const { groups, groupIndex, offset } = splitGroups(items, index);
  const group = groups[groupIndex];
  group.splice(offset, 1);
  if (group.length === 0) groups.splice(groupIndex, 1);
  return flattenGroups(groups);
}

// Gün sayısı seans sayısına tam bölünmüyorsa ve programın kendi haftalık düzeni yoksa plan sırayla döner.
const rotates = (p: ProgramDef, days: number): boolean =>
  p.sessions.length > 1 && !(p.rotation && p.rotation[days]) && days % p.sessions.length !== 0;

/** Web applyProgram: seansları ekler (aynısı varsa eklemez), istenirse haftalık plana yerleştirir. */
export function applyPreset(
  state: State,
  presetId: string,
  days: number,
  placeInPlan: boolean,
  now = Date.now(),
): ApplyPresetResult | null {
  const def = programById(presetId);
  if (!def) return null;
  const added: string[] = [];
  const ids = def.sessions.map((session, index) => {
    const found = state.programs.find(
      x => x.lib === def.id && presetSessionIndex(x as unknown as NamedProgram) === index,
    );
    if (found) return String(found.id);
    const id = makeId(now);
    state.programs.push({
      id,
      name: presetSessionName(def, index),
      selectedDate: ymd(new Date(now)),
      lib: def.id,
      items: session.items.map(([ex, sets, reps]) => ({ ex, sets, reps })),
    });
    added.push(id);
    return id;
  });
  if (placeInPlan) {
    const plan = clonePlan(state.plan);
    const old = plan.days;
    const next: Plan["days"] = {};
    for (const [code, i] of weeklyPlan(def, days)) {
      next[code] = { prog: ids[i], time: (old[code] && old[code].time) || "19:00" };
    }
    plan.days = next;
    state.goal = days;
    if (rotates(def, days)) {
      plan.mode = "rot";
      plan.rot = [...ids];
      startRotation(plan, new Date(now));
    } else {
      plan.mode = "fixed";
    }
    state.plan = plan;
  }
  return { ids, added, placed: placeInPlan };
}

/** Hazır programın hangi gün hangi seansı koyacağı (metinsiz). */
export function presetPlanSummary(presetId: string, days: number): PresetPlanSummary | null {
  const def = programById(presetId);
  if (!def) return null;
  const week = weeklyPlan(def, days);
  const count = def.sessions.length;
  const day = (code: string, sessionIndex: number): PresetPlanDay => ({
    code,
    sessionIndex,
    sessionName: count > 1 ? def.sessions[sessionIndex].name : null,
  });
  if (!rotates(def, days)) return { rotates: false, weeks: [week.map(([code, i]) => day(code, i))] };
  return {
    rotates: true,
    weeks: [0, 1].map(k => week.map(([code], j) => day(code, (k * week.length + j) % count))),
  };
}

/** Süperset etiketleri: A1/A2, B1/B2; tek başına hareketlerde "". */
export function ssLabels(items: readonly { ss?: unknown }[]): string[] {
  const groups: number[][] = [];
  items.forEach((it, k) => {
    if (it.ss && k > 0) groups[groups.length - 1].push(k);
    else groups.push([k]);
  });
  const out = items.map(() => "");
  let g = 0;
  for (const group of groups) {
    if (group.length < 2) continue;
    const letter = String.fromCharCode(65 + g++);
    group.forEach((k, j) => {
      out[k] = letter + (j + 1);
    });
  }
  return out;
}

/** "Yalnız ağırlık" seçiliyken yoga içeren programlar gizlenir (web visiblePrograms). */
export function visiblePrograms(state: State): Stamped[] {
  const pref = state.prefs?.focus;
  const focus = pref === "lift" || pref === "yoga" ? pref : "both";
  return state.programs.filter(p =>
    programVisible(focus, p.items ?? [], ex => exerciseGroup(state, ex)),
  );
}

/** Birincil "Başla" hangi programda: bugün planlı olan, yoksa listedeki ilk program. */
export function todaysProgramId(state: State, now = Date.now()): string | null {
  const programs = visiblePrograms(state);
  const planned = plannedOn(state.plan as Plan, programs as any, ymd(new Date(now)));
  return planned?.id ?? programs[0]?.id ?? null;
}
