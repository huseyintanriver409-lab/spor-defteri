import { describe, expect, it } from "vitest";
import { searchFold, setLangPref } from "@spor-defteri/core/i18n";
import { LIB } from "@spor-defteri/core/library";
import { matchesExercise } from "@spor-defteri/core/names";
import { DEFAULTS } from "@spor-defteri/core/schema";
import {
  ALL_GROUP,
  filterExercises,
  type ExerciseOption,
} from "../apps/mobile/src/store/exerciseSearch.ts";
import {
  afterWarmupLogged,
  buildWarmupPlan,
  skipRemainingWarmups,
  startWarmupStep,
} from "../apps/mobile/src/store/warmupFlow.ts";
import {
  addExerciseToLive,
  completeLiveSet,
  finishLiveSession,
  startLiveSession,
} from "../apps/mobile/src/store/f1Actions.ts";

function buildExerciseCatalog(
  favs: string[] = [],
  custom: { name: string; group: string }[] = [],
): ExerciseOption[] {
  const favSet = new Set(favs);
  const list: ExerciseOption[] = [];
  const seen = new Set<string>();
  for (const [group, names] of Object.entries(LIB)) {
    for (const name of names) {
      if (seen.has(name)) continue;
      seen.add(name);
      list.push({ name, group, isCustom: false, isFav: favSet.has(name) });
    }
  }
  for (const c of custom) {
    if (seen.has(c.name)) continue;
    seen.add(c.name);
    list.push({ name: c.name, group: c.group, isCustom: true, isFav: favSet.has(c.name) });
  }
  return list;
}

describe("searchFold & matchesExercise Turkish/accent folding", () => {
  it("folds all Turkish characters safely regardless of case", () => {
    setLangPref("tr");
    expect(searchFold("ÇĞİIÖŞÜçğıiöşü")).toBe("cgiiosucgiiosu");
    expect(searchFold("Incline")).toBe("incline");
    expect(searchFold("İncline")).toBe("incline");
    expect(searchFold("ŞINAV")).toBe("sinav");
    expect(searchFold("GÖĞÜS")).toBe("gogus");
    expect(matchesExercise("Push-up", "Şınav")).toBe(true);
    expect(matchesExercise("Push-up", "sinav")).toBe(true);
    expect(matchesExercise("Pull-up", "BARFİKS")).toBe(true);
    expect(matchesExercise("Incline Bench Press", "Eğik bench")).toBe(true);
  });
});

describe("mobile exerciseSearch (filterExercises)", () => {
  const catalog = buildExerciseCatalog(
    ["Back Squat", "Incline Dumbbell Press"],
    [{ name: "Özel Şınav Varyasyonu", group: "Göğüs" }],
  );

  it("matches Turkish case variants, aliases, multi-word queries, muscle groups, and custom exercises", () => {
    setLangPref("tr");

    // Alias araması
    const pushupRes = filterExercises(catalog, {
      query: "şınav",
      groupFilter: ALL_GROUP,
      onlyFavs: false,
      lang: "tr",
    });
    expect(pushupRes.some(e => e.name === "Push-up")).toBe(true);
    expect(pushupRes.some(e => e.name === "Özel Şınav Varyasyonu")).toBe(true);

    const pullupRes = filterExercises(catalog, {
      query: "barfiks",
      groupFilter: ALL_GROUP,
      onlyFavs: false,
      lang: "tr",
    });
    expect(pullupRes.some(e => e.name === "Pull-up")).toBe(true);

    // Çok kelimeli (token bazlı) arama
    const inclineBenchRes = filterExercises(catalog, {
      query: "incline bench",
      groupFilter: ALL_GROUP,
      onlyFavs: false,
      lang: "tr",
    });
    expect(inclineBenchRes.some(e => e.name === "Incline Bench Press")).toBe(true);

    const reversedTokensRes = filterExercises(catalog, {
      query: "press dumbbell incline",
      groupFilter: ALL_GROUP,
      onlyFavs: false,
      lang: "tr",
    });
    expect(reversedTokensRes.some(e => e.name === "Incline Dumbbell Press")).toBe(true);

    // Kas grubu adına göre arama (Türkçe büyük/küçük harf)
    const chestRes = filterExercises(catalog, {
      query: "göğüs",
      groupFilter: ALL_GROUP,
      onlyFavs: false,
      lang: "tr",
    });
    expect(chestRes.some(e => e.name === "Bench Press (Barbell)")).toBe(true);
    expect(chestRes.some(e => e.name === "Özel Şınav Varyasyonu")).toBe(true);
  });

  it("searches across all exercises even when groupFilter or onlyFavs is active, prioritizing active filter matches", () => {
    setLangPref("tr");

    // Bacak (Ön) seçiliyken "bench" arandığında Göğüs hareketleri gizlenmemeli
    const resWithGroup = filterExercises(catalog, {
      query: "bench",
      groupFilter: "Bacak (Ön)",
      onlyFavs: false,
      lang: "tr",
    });
    expect(resWithGroup.some(e => e.name === "Bench Press (Barbell)")).toBe(true);

    // Yalnız Favoriler aktifken "pull-up" arandığında favori olmayan Pull-up da bulunmalı
    const resWithFavs = filterExercises(catalog, {
      query: "pull-up",
      groupFilter: ALL_GROUP,
      onlyFavs: true,
      lang: "tr",
    });
    expect(resWithFavs.some(e => e.name === "Pull-up")).toBe(true);

    // Aktif grup filtresine uyan eşleşmeler diğerlerinden üstte sıralanmalı
    const pressInChest = filterExercises(catalog, {
      query: "press",
      groupFilter: "Bacak (Ön)",
      onlyFavs: false,
      lang: "tr",
    });
    expect(pressInChest.length).toBeGreaterThan(2);
    expect(pressInChest[0].group).toBe("Bacak (Ön)");
    expect(pressInChest.some(e => e.group === "Göğüs")).toBe(true);
  });

  it("enforces groupFilter and onlyFavs strictly when query is empty", () => {
    const onlyFavList = filterExercises(catalog, {
      query: "   ",
      groupFilter: ALL_GROUP,
      onlyFavs: true,
      lang: "tr",
    });
    expect(onlyFavList.map(e => e.name).sort()).toEqual([
      "Back Squat",
      "Incline Dumbbell Press",
    ]);

    const legList = filterExercises(catalog, {
      query: "",
      groupFilter: "Bacak (Ön)",
      onlyFavs: false,
      lang: "tr",
    });
    expect(legList.length).toBeGreaterThan(0);
    expect(legList.every(e => e.group === "Bacak (Ön)")).toBe(true);
  });
});

describe("mobile warmup flow + live session integration", () => {
  it("logs 2 of 3+ warmups, skips remaining warmups back to working weight, then logs work sets and finishes session", () => {
    const state = DEFAULTS();
    const t0 = new Date(2026, 4, 20, 18, 0, 0).getTime();
    const live = startLiveSession(state, null, t0);
    addExerciseToLive(state, "Bench Press (Barbell)", 3);

    const workWeight = 100;
    const workReps = 8;
    const plan = buildWarmupPlan(workWeight, 20);
    expect(plan.length).toBeGreaterThanOrEqual(3);

    // 1. Isınma adımını başlat
    const step1 = startWarmupStep(plan, 0, { w: workWeight, r: workReps });
    expect(step1).not.toBeNull();
    expect(step1!.workBackup).toEqual({ w: 100, r: 8 });
    expect(step1!.next).toEqual({ w: plan[0].w, r: plan[0].r, t: "w" });

    // 1. Isınma setini kaydet
    const w1 = completeLiveSet(
      state,
      { ex: "Bench Press (Barbell)", w: step1!.next.w, r: step1!.next.r, t: "w" },
      t0 + 60_000,
    );
    expect(w1.ok).toBe(true);
    expect(w1.restSeconds).toBe(0);
    expect(live.items[0].done).toBe(0); // Isınma çalışma seti sayacını artırmaz!

    const after1 = afterWarmupLogged(plan, 1, step1!.workBackup);
    expect(after1.done).toBe(false);
    expect(after1.canSkipToWork).toBe(true);
    expect(after1.next).toEqual({ w: plan[1].w, r: plan[1].r, t: "w" });

    // 2. Isınma setini kaydet
    const w2 = completeLiveSet(
      state,
      { ex: "Bench Press (Barbell)", w: after1.next!.w, r: after1.next!.r, t: "w" },
      t0 + 120_000,
    );
    expect(w2.ok).toBe(true);
    expect(w2.restSeconds).toBe(0);
    expect(live.items[0].done).toBe(0);

    // Entries'te 2 ısınma seti t: "w" ile kayıtlı
    const entry = state.entries.find(e => e.ex === "Bench Press (Barbell)");
    expect(entry?.sets).toHaveLength(2);
    expect(entry?.sets.every((s: any) => s.t === "w")).toBe(true);

    // 3. Isınma önerilir ama kullanıcı kalanları bırakmak ister
    const after2 = afterWarmupLogged(plan, 2, after1.workBackup);
    expect(after2.done).toBe(false);
    expect(after2.canSkipToWork).toBe(true);

    const skipped = skipRemainingWarmups(after2.workBackup);
    expect(skipped).toEqual({
      workBackup: null,
      next: { w: 100, r: 8, t: "" },
    });

    // Çalışma seti 1 ve 2 kaydedilir
    const work1 = completeLiveSet(
      state,
      { ex: "Bench Press (Barbell)", w: skipped!.next.w, r: skipped!.next.r, rir: 2 },
      t0 + 240_000,
    );
    expect(work1.ok).toBe(true);
    expect(work1.restSeconds).toBeGreaterThan(0);
    expect(live.items[0].done).toBe(1);

    const work2 = completeLiveSet(
      state,
      { ex: "Bench Press (Barbell)", w: 100, r: 8, rir: 1 },
      t0 + 360_000,
    );
    expect(work2.ok).toBe(true);
    expect(live.items[0].done).toBe(2);

    // Toplam 4 set (2 ısınma + 2 çalışma), seans bitirilince session kaydı oluşur
    expect(entry?.sets).toHaveLength(4);
    const fin = finishLiveSession(state, t0 + 30 * 60_000);
    expect(fin.finished).toBe(true);
    expect(fin.session).not.toBeNull();
    expect(state.sessions).toHaveLength(1);
    expect(state.live).toBeNull();
  });

  it("auto-restores working weight after final warmup step and handles manual warmup without backup", () => {
    const plan = buildWarmupPlan(60, 0); // dumbbell/machine: 2 steps
    expect(plan.length).toBe(2);

    const backup = { w: 60, r: 10 };
    const afterLast = afterWarmupLogged(plan, plan.length, backup);
    expect(afterLast.done).toBe(true);
    expect(afterLast.canSkipToWork).toBe(false);
    expect(afterLast.workBackup).toBeNull();
    expect(afterLast.next).toEqual({ w: 60, r: 10, t: "" });

    // Rehber dışı manuel ısınma
    const manualAfter = afterWarmupLogged(plan, 1, null);
    expect(manualAfter.done).toBe(true);
    expect(manualAfter.next).toBeNull();
    expect(skipRemainingWarmups(null)).toBeNull();
  });
});
