import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Notifications from "expo-notifications";
import { CARDIO, LIB, YOGA } from "@spor-defteri/core/library";
import { requirementOf } from "@spor-defteri/core/equipment";
import { resolveExerciseName } from "@spor-defteri/core/names";
import { sessionEntries, targetSets } from "@spor-defteri/core/session-load";
import { timedExercise, type WorkSet } from "@spor-defteri/core/training";
import { useAppStore } from "../src/store/AppStoreContext";
import type { LiveSession } from "../src/store/f1Actions";
import {
  afterWarmupLogged,
  buildWarmupPlan,
  skipRemainingWarmups,
  startWarmupStep,
  type WorkBackup,
} from "../src/store/warmupFlow";
import { createTapGuard } from "../src/store/tapGuard";
import { ExercisePickerModal } from "../src/components/ExercisePickerModal";
import { ensureNotificationPermission } from "../src/notifications/restTimer";

const KEEP_AWAKE_TAG = "spor-defteri-live-workout";
const CARDIO_SET = new Set(LIB[CARDIO] || []);
const YOGA_SET = new Set(LIB[YOGA] || []);
const QUICK_RESTS = [60, 90, 120, 180];

type SetType = "" | "w" | "d" | "f";

function formatClock(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function parseNum(raw: string): number {
  const n = Number(raw.replace(",", ".").trim());
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export default function LiveWorkoutScreen() {
  const {
    state,
    palette,
    lang,
    restRemainingSec,
    startRest,
    stopRest,
    adjustRest,
    addExerciseToLive,
    completeLiveSet,
    finishLiveSession,
    deleteEntrySet,
    updateState,
  } = useAppStore();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isTr = lang === "tr";

  const live = state.live as LiveSession | null;
  const [elapsedSec, setElapsedSec] = useState(0);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);

  const [weightStr, setWeightStr] = useState("60");
  const [repsStr, setRepsStr] = useState("10");
  const [secStr, setSecStr] = useState("45");
  const [rir, setRir] = useState<number | null>(2);
  const [setType, setSetType] = useState<SetType>("");
  const [workBackup, setWorkBackup] = useState<WorkBackup | null>(null);
  const [acceptTap] = useState(() => createTapGuard());

  // Ekranı açık tut (prefs.wake)
  const keepAwakeEnabled = state.prefs?.wake !== false;
  const hasLive = Boolean(live);
  useEffect(() => {
    if (!keepAwakeEnabled || !hasLive) return;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [keepAwakeEnabled, hasLive]);

  // Canlı süre sayacı
  useEffect(() => {
    if (!live?.start) {
      setElapsedSec(0);
      return;
    }
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - live.start) / 1000)));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [live?.start]);

  // Bildirim izin durumu
  useEffect(() => {
    Notifications.getPermissionsAsync()
      .then(p => setNotifGranted(p.granted))
      .catch(() => setNotifGranted(false));
  }, []);

  const activeItem = live?.items?.[live.idx] ?? live?.items?.[0] ?? null;
  const activeEx = activeItem?.ex ?? "";

  // Hareket değişince son kayıttan otomatik doldur
  useEffect(() => {
    if (!activeEx) return;
    let latestTs = -1;
    let found: WorkSet | null = null;
    for (const e of state.entries) {
      if (e.ex !== activeEx || !Array.isArray(e.sets) || e.sets.length === 0) {
        continue;
      }
      const ts = typeof e.ts === "number" ? e.ts : 0;
      if (ts >= latestTs) {
        latestTs = ts;
        const sets = e.sets as WorkSet[];
        const lastWork = [...sets].reverse().find(s => s.t !== "w");
        found = lastWork ?? sets[sets.length - 1];
      }
    }
    if (found) {
      if (found.w != null) setWeightStr(String(found.w));
      if (found.sec != null && Number(found.sec) > 0) {
        setSecStr(String(found.sec));
      } else if (found.r != null) {
        setRepsStr(String(found.r));
      }
      setRir(found.rir != null && found.rir !== "" ? Number(found.rir) : 2);
    }
    setSetType("");
    setWorkBackup(null);
  }, [activeEx]);

  const doneByEx = useMemo(() => {
    const map = new Map<string, number>();
    if (!live) return map;
    const rows = sessionEntries(state.entries as any, live);
    for (const row of rows) {
      map.set(row.ex, (map.get(row.ex) ?? 0) + row.sets);
    }
    return map;
  }, [live, state.entries]);

  const allDone = useMemo(() => {
    if (!live || !live.items || live.items.length === 0) return false;
    return live.items.every(it => (doneByEx.get(it.ex) ?? 0) >= targetSets(it));
  }, [live, doneByEx]);

  const { isTimed, isCardio, barWeight } = useMemo(() => {
    if (!activeEx) return { isTimed: false, isCardio: false, barWeight: 0 };
    const resolved = resolveExerciseName(activeEx);
    const customItem = state.custom.find(c => c.name === activeEx);
    const cardio =
      CARDIO_SET.has(activeEx) ||
      CARDIO_SET.has(resolved) ||
      customItem?.group === CARDIO;
    const yoga =
      YOGA_SET.has(activeEx) ||
      YOGA_SET.has(resolved) ||
      customItem?.group === YOGA;
    const pref = state.exPrefs?.[activeEx]?.timed;
    const timed = timedExercise(
      activeEx,
      cardio,
      yoga,
      typeof pref === "boolean" ? pref : undefined,
    );
    const customEquip = state.custom
      .filter((c): c is { name: string; need?: string[] } => typeof c.name === "string")
      .map(c => ({
        name: c.name,
        need: Array.isArray(c.need) ? (c.need as string[]) : undefined,
      }));
    const prefBar = state.exPrefs?.[activeEx]?.bar;
    const bar =
      cardio || timed
        ? 0
        : prefBar != null && Number.isFinite(Number(prefBar))
          ? Number(prefBar)
          : requirementOf(activeEx, customEquip)?.need.includes("barbell")
            ? 20
            : 0;
    return { isTimed: timed, isCardio: cardio, barWeight: bar };
  }, [activeEx, state.custom, state.exPrefs]);

  const activeEntry = useMemo(() => {
    if (!live || !activeEx) return null;
    return (
      state.entries.find(e => e.date === live.date && e.ex === activeEx) ?? null
    );
  }, [live, activeEx, state.entries]);

  const activeDone = activeEx ? (doneByEx.get(activeEx) ?? 0) : 0;

  const warmDone = useMemo(() => {
    if (!activeEntry || !Array.isArray(activeEntry.sets)) return 0;
    const sid = live?.sessionId;
    return (activeEntry.sets as (WorkSet & { sid?: string })[]).filter(
      s => s.t === "w" && (!sid || s.sid === sid),
    ).length;
  }, [activeEntry, live?.sessionId]);

  const warmPlan = useMemo(() => {
    if (!activeEx || isCardio || isTimed || activeDone > 0) return [];
    const baseWorkWeight = workBackup ? workBackup.w : parseNum(weightStr);
    return buildWarmupPlan(baseWorkWeight, barWeight);
  }, [activeEx, isCardio, isTimed, activeDone, workBackup, weightStr, barWeight]);

  const handleSelectWarmup = (index: number) => {
    const currentWork: WorkBackup = {
      w: parseNum(weightStr),
      r: Math.max(1, Math.round(parseNum(repsStr))),
    };
    const res = startWarmupStep(warmPlan, index, currentWork, workBackup);
    if (!res) return;
    setWorkBackup(res.workBackup);
    setWeightStr(String(res.next.w));
    setRepsStr(String(res.next.r));
    setSetType("w");
  };

  const handleSkipWarmups = () => {
    const res = skipRemainingWarmups(workBackup);
    if (!res) return;
    setWorkBackup(null);
    setWeightStr(String(res.next.w));
    setRepsStr(String(res.next.r));
    setSetType("");
  };

  const handleSelectSetType = (nextType: SetType) => {
    if (nextType !== "w" && workBackup) {
      const res = skipRemainingWarmups(workBackup);
      if (res) {
        setWorkBackup(null);
        setWeightStr(String(res.next.w));
        setRepsStr(String(res.next.r));
      }
    }
    setSetType(nextType);
  };

  const handleSelectItemIdx = (index: number) => {
    updateState(draft => {
      if (draft.live) {
        (draft.live as LiveSession).idx = index;
      }
    });
  };

  const handleAddExercise = (exName: string) => {
    addExerciseToLive(exName, 3);
  };

  const handleCompleteSet = () => {
    if (!activeEx) {
      setPickerVisible(true);
      return;
    }
    if (!acceptTap()) return;
    const w = parseNum(weightStr);
    const loggedType = setType;
    if (isTimed) {
      const sec = Math.max(1, Math.round(parseNum(secStr)));
      completeLiveSet({
        ex: activeEx,
        w,
        sec,
        rir,
        t: loggedType || undefined,
      });
    } else {
      const r = Math.max(1, Math.round(parseNum(repsStr)));
      completeLiveSet({
        ex: activeEx,
        w,
        r,
        rir,
        t: loggedType || undefined,
      });
    }

    if (loggedType === "w") {
      if (workBackup) {
        const after = afterWarmupLogged(warmPlan, warmDone + 1, workBackup);
        setWorkBackup(after.workBackup);
        if (after.next) {
          setWeightStr(String(after.next.w));
          setRepsStr(String(after.next.r));
          setSetType(after.next.t);
        } else {
          setSetType("");
        }
      } else {
        setSetType("");
      }
    } else if (workBackup) {
      setWorkBackup(null);
    }
  };

  const handleRequestNotif = useCallback(async () => {
    const res = await ensureNotificationPermission();
    setNotifGranted(res.granted);
  }, []);

  const confirmFinish = () => {
    Alert.alert(
      isTr ? "Antrenmanı Bitir" : "Finish Workout",
      isTr
        ? "Canlı antrenmanı bitirip seansı kaydetmek istiyor musunuz?"
        : "Finish the live workout and save this session?",
      [
        { text: isTr ? "Vazgeç" : "Cancel", style: "cancel" },
        {
          text: isTr ? "Bitir" : "Finish",
          onPress: () => {
            finishLiveSession();
            router.back();
          },
        },
      ],
    );
  };

  const confirmCancel = () => {
    Alert.alert(
      isTr ? "Antrenmanı İptal Et" : "Cancel Workout",
      isTr
        ? "Canlı oturum kapatılacak (kaydedilmiş setler defterde kalır). Emin misiniz?"
        : "This closes the live session (already logged sets remain in your log). Continue?",
      [
        { text: isTr ? "Vazgeç" : "Back", style: "cancel" },
        {
          text: isTr ? "İptal Et" : "Cancel Workout",
          style: "destructive",
          onPress: () => {
            stopRest();
            updateState(draft => {
              draft.live = null;
              draft.active = null;
            });
            router.back();
          },
        },
      ],
    );
  };

  const confirmDeleteSet = (entryId: string, setIndex: number) => {
    Alert.alert(
      isTr ? "Seti Sil" : "Delete Set",
      isTr ? `#${setIndex + 1} seti silinsin mi?` : `Delete set #${setIndex + 1}?`,
      [
        { text: isTr ? "Vazgeç" : "Cancel", style: "cancel" },
        {
          text: isTr ? "Sil" : "Delete",
          style: "destructive",
          onPress: () => {
            deleteEntrySet(entryId, setIndex);
          },
        },
      ],
    );
  };

  if (!live) {
    return (
      <View
        style={[
          styles.emptyRoot,
          { backgroundColor: palette.bg, paddingTop: insets.top },
        ]}
      >
        <Text style={[styles.emptyTitle, { color: palette.text }]}>
          {isTr ? "Aktif canlı antrenman yok." : "No active live workout."}
        </Text>
        <Pressable
          onPress={() => router.back()}
          style={[styles.primaryBtn, { backgroundColor: palette.primary, paddingHorizontal: 24 }]}
        >
          <Text style={styles.primaryBtnText}>{isTr ? "Geri Dön" : "Go Back"}</Text>
        </Pressable>
      </View>
    );
  }

  const activeTarget = activeItem ? targetSets(activeItem) : 3;

  const setTypeOptions: { value: SetType; label: string }[] = [
    { value: "", label: "Normal" },
    { value: "w", label: isTr ? "Isınma" : "Warmup" },
    { value: "d", label: "Drop" },
    { value: "f", label: isTr ? "Tükeniş" : "Failure" },
  ];

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: palette.bg, paddingTop: insets.top },
      ]}
    >
      {/* Üst Bar */}
      <View
        style={[
          styles.topBar,
          { backgroundColor: palette.card, borderBottomColor: palette.border },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={[styles.topBtn, { backgroundColor: palette.chipBg }]}
        >
          <Ionicons name="chevron-down" size={18} color={palette.text} />
          <Text style={[styles.topBtnText, { color: palette.text }]}>
            {isTr ? "Küçült" : "Minimize"}
          </Text>
        </Pressable>

        <View style={styles.clockWrap}>
          <View style={[styles.liveDot, { backgroundColor: palette.success }]} />
          <Text style={[styles.clockText, { color: palette.text }]}>
            {formatClock(elapsedSec)}
          </Text>
        </View>

        <Pressable
          onPress={confirmFinish}
          style={[
            styles.topBtn,
            {
              backgroundColor: allDone ? palette.success : palette.primary,
            },
          ]}
        >
          <Ionicons name="checkmark" size={18} color="#FFFFFF" />
          <Text style={[styles.topBtnText, { color: "#FFFFFF" }]}>
            {isTr ? "Bitir" : "Finish"}
          </Text>
        </Pressable>
      </View>

      {/* Yatay Hareket Şeridi */}
      <View
        style={[
          styles.stripWrap,
          { backgroundColor: palette.card, borderBottomColor: palette.border },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.stripContent}
        >
          {live.items.map((it, idx) => {
            const done = doneByEx.get(it.ex) ?? 0;
            const target = targetSets(it);
            const selected = idx === live.idx;
            const completed = done >= target;
            return (
              <Pressable
                key={`${it.ex}-${idx}`}
                onPress={() => handleSelectItemIdx(idx)}
                style={[
                  styles.exChip,
                  {
                    backgroundColor: selected
                      ? palette.primary
                      : palette.chipBg,
                    borderColor: completed
                      ? palette.success
                      : selected
                        ? palette.primary
                        : palette.border,
                  },
                ]}
              >
                {completed && (
                  <Ionicons
                    name="checkmark-circle"
                    size={14}
                    color={selected ? "#FFFFFF" : palette.success}
                  />
                )}
                <Text
                  style={[
                    styles.exChipText,
                    { color: selected ? "#FFFFFF" : palette.text },
                  ]}
                  numberOfLines={1}
                >
                  {it.ex}
                </Text>
                <Text
                  style={[
                    styles.exChipCount,
                    {
                      color: selected
                        ? "rgba(255,255,255,0.85)"
                        : palette.textMuted,
                    },
                  ]}
                >
                  {done}/{target}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => setPickerVisible(true)}
            style={[
              styles.addExChip,
              {
                backgroundColor: palette.cardAlt,
                borderColor: palette.primary,
              },
            ]}
          >
            <Ionicons name="add" size={16} color={palette.primary} />
            <Text style={[styles.addExText, { color: palette.primary }]}>
              {isTr ? "Hareket" : "Exercise"}
            </Text>
          </Pressable>
        </ScrollView>
      </View>

      {/* Ana İçerik */}
      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        keyboardShouldPersistTaps="always"
      >
        {/* Hedefler Tamamlandı Banner */}
        {allDone && (
          <View
            style={[
              styles.doneBanner,
              {
                backgroundColor: palette.isDark ? "#064E3B" : "#DCFCE7",
                borderColor: palette.success,
              },
            ]}
          >
            <View style={styles.doneBannerTextWrap}>
              <Ionicons
                name="trophy"
                size={20}
                color={palette.success}
              />
              <Text
                style={[
                  styles.doneBannerTitle,
                  { color: palette.isDark ? "#ECFDF5" : "#14532D" },
                ]}
              >
                {isTr
                  ? "Tüm Hedef Setler Bitti — Antrenmanı Bitir"
                  : "All Target Sets Done — Finish Workout"}
              </Text>
            </View>
            <Pressable
              onPress={confirmFinish}
              style={[styles.doneFinishBtn, { backgroundColor: palette.success }]}
            >
              <Text style={styles.doneFinishBtnText}>
                {isTr ? "Bitir" : "Finish"}
              </Text>
            </Pressable>
          </View>
        )}

        {/* Aktif Hareket Kartı */}
        {!activeItem ? (
          <View
            style={[
              styles.card,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.emptyCardTitle, { color: palette.text }]}>
              {isTr ? "Henüz hareket eklenmedi" : "No exercise added yet"}
            </Text>
            <Text style={[styles.emptyCardSub, { color: palette.textMuted }]}>
              {isTr
                ? "Başlamak için ilk hareketi seçin."
                : "Pick your first exercise to start logging sets."}
            </Text>
            <Pressable
              onPress={() => setPickerVisible(true)}
              style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
            >
              <Ionicons name="add-circle" size={20} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>
                {isTr ? "+ Hareket Ekle" : "+ Add Exercise"}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View
            style={[
              styles.card,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <View style={styles.activeHeader}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.activeExName, { color: palette.text }]}>
                  {activeEx}
                </Text>
                <Text style={[styles.activeProgress, { color: palette.textMuted }]}>
                  {isTr ? "Hedef" : "Target"}: {activeDone} / {activeTarget} set
                  {activeItem.reps ? ` · ${activeItem.reps} ${isTr ? "tekrar" : "reps"}` : ""}
                </Text>
              </View>
              <View
                style={[
                  styles.progressBadge,
                  {
                    backgroundColor:
                      activeDone >= activeTarget
                        ? palette.success
                        : palette.chipBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.progressBadgeText,
                    {
                      color:
                        activeDone >= activeTarget ? "#FFFFFF" : palette.text,
                    },
                  ]}
                >
                  {activeDone}/{activeTarget}
                </Text>
              </View>
            </View>

            {/* Ağırlık */}
            <View style={styles.inputCol}>
              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>
                {isTr ? "Ağırlık (kg)" : "Weight (kg)"}
              </Text>
              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() =>
                    setWeightStr(
                      String(
                        Math.max(
                          0,
                          Math.round((parseNum(weightStr) - 2.5) * 100) / 100,
                        ),
                      ),
                    )
                  }
                  style={[
                    styles.stepBtn,
                    { backgroundColor: palette.chipBg, borderColor: palette.border },
                  ]}
                >
                  <Text style={[styles.stepBtnText, { color: palette.text }]}>
                    -2.5
                  </Text>
                </Pressable>
                <TextInput
                  value={weightStr}
                  onChangeText={setWeightStr}
                  keyboardType="decimal-pad"
                  style={[
                    styles.numInput,
                    {
                      backgroundColor: palette.cardAlt,
                      borderColor: palette.border,
                      color: palette.text,
                    },
                  ]}
                />
                <Pressable
                  onPress={() =>
                    setWeightStr(
                      String(
                        Math.round((parseNum(weightStr) + 2.5) * 100) / 100,
                      ),
                    )
                  }
                  style={[
                    styles.stepBtn,
                    { backgroundColor: palette.chipBg, borderColor: palette.border },
                  ]}
                >
                  <Text style={[styles.stepBtnText, { color: palette.text }]}>
                    +2.5
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Tekrar veya Süre */}
            <View style={styles.inputCol}>
              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>
                {isTimed
                  ? isTr
                    ? "Süre (sn)"
                    : "Duration (sec)"
                  : isTr
                    ? "Tekrar"
                    : "Reps"}
              </Text>
              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() =>
                    isTimed
                      ? setSecStr(String(Math.max(5, Math.round(parseNum(secStr) - 5))))
                      : setRepsStr(String(Math.max(1, Math.round(parseNum(repsStr) - 1))))
                  }
                  style={[
                    styles.stepBtn,
                    { backgroundColor: palette.chipBg, borderColor: palette.border },
                  ]}
                >
                  <Text style={[styles.stepBtnText, { color: palette.text }]}>
                    {isTimed ? "-5" : "-1"}
                  </Text>
                </Pressable>
                <TextInput
                  value={isTimed ? secStr : repsStr}
                  onChangeText={isTimed ? setSecStr : setRepsStr}
                  keyboardType="number-pad"
                  style={[
                    styles.numInput,
                    {
                      backgroundColor: palette.cardAlt,
                      borderColor: palette.border,
                      color: palette.text,
                    },
                  ]}
                />
                <Pressable
                  onPress={() =>
                    isTimed
                      ? setSecStr(String(Math.round(parseNum(secStr) + 5)))
                      : setRepsStr(String(Math.round(parseNum(repsStr) + 1)))
                  }
                  style={[
                    styles.stepBtn,
                    { backgroundColor: palette.chipBg, borderColor: palette.border },
                  ]}
                >
                  <Text style={[styles.stepBtnText, { color: palette.text }]}>
                    {isTimed ? "+5" : "+1"}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Isınma Rehberi */}
            {warmPlan.length > 0 && (
              <View
                style={[
                  styles.warmupBox,
                  {
                    backgroundColor: palette.cardAlt,
                    borderColor: workBackup ? palette.warning : palette.border,
                  },
                ]}
              >
                <View style={styles.warmupHeader}>
                  <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>
                    {isTr ? "Isınma Rehberi" : "Warmup Guide"}
                  </Text>
                  <Text style={[styles.warmupCount, { color: palette.textMuted }]}>
                    {warmDone}/{warmPlan.length}
                  </Text>
                </View>
                <View style={styles.chipRow}>
                  {warmPlan.map((step, j) => {
                    const isDone = j < warmDone;
                    const isNext = j === warmDone;
                    return (
                      <Pressable
                        key={`warm-${j}-${step.w}-${step.r}`}
                        onPress={() => handleSelectWarmup(j)}
                        style={[
                          styles.warmChip,
                          {
                            backgroundColor: isDone
                              ? palette.isDark
                                ? "#064E3B"
                                : "#DCFCE7"
                              : isNext
                                ? palette.isDark
                                  ? "#451A03"
                                  : "#FEF3C7"
                                : palette.chipBg,
                            borderColor: isDone
                              ? palette.success
                              : isNext
                                ? palette.warning
                                : palette.border,
                          },
                        ]}
                      >
                        {isDone && (
                          <Ionicons
                            name="checkmark-circle"
                            size={14}
                            color={palette.success}
                          />
                        )}
                        <Text
                          style={[
                            styles.miniChipText,
                            {
                              color: isDone
                                ? palette.isDark
                                  ? "#A7F3D0"
                                  : "#166534"
                                : isNext
                                  ? palette.isDark
                                    ? "#FDE68A"
                                    : "#92400E"
                                  : palette.text,
                            },
                          ]}
                        >
                          {step.w} kg × {step.r}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {workBackup && (
                  <Pressable
                    onPress={handleSkipWarmups}
                    style={[
                      styles.skipWarmBtn,
                      {
                        backgroundColor: palette.primary,
                      },
                    ]}
                  >
                    <Ionicons name="arrow-forward-circle" size={16} color="#FFFFFF" />
                    <Text style={styles.skipWarmBtnText}>
                      {isTr
                        ? `Çalışma Setine Geç (${workBackup.w} kg × ${workBackup.r})`
                        : `Switch to Working Set (${workBackup.w} kg × ${workBackup.r})`}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* RIR */}
            <View style={styles.chipBlock}>
              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>
                RIR
              </Text>
              <View style={styles.chipRow}>
                {[null, 0, 1, 2, 3, 4, 5].map(v => {
                  const active = rir === v;
                  return (
                    <Pressable
                      key={v === null ? "none" : String(v)}
                      onPress={() => setRir(v)}
                      style={[
                        styles.miniChip,
                        {
                          backgroundColor: active
                            ? palette.primary
                            : palette.chipBg,
                          borderColor: active ? palette.primary : palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.miniChipText,
                          { color: active ? "#FFFFFF" : palette.text },
                        ]}
                      >
                        {v === null ? "—" : String(v)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Set Tipi */}
            <View style={styles.chipBlock}>
              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>
                {isTr ? "Set Tipi" : "Set Type"}
              </Text>
              <View style={styles.chipRow}>
                {setTypeOptions.map(opt => {
                  const active = setType === opt.value;
                  return (
                    <Pressable
                      key={opt.value || "normal"}
                      onPress={() => handleSelectSetType(opt.value)}
                      style={[
                        styles.typeChip,
                        {
                          backgroundColor: active
                            ? palette.primary
                            : palette.chipBg,
                          borderColor: active ? palette.primary : palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.miniChipText,
                          { color: active ? "#FFFFFF" : palette.text },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Büyük Seti Tamamla Butonu */}
            <Pressable
              onPress={handleCompleteSet}
              style={[styles.completeBtn, { backgroundColor: palette.primary }]}
            >
              <Ionicons name="checkmark-done" size={22} color="#FFFFFF" />
              <Text style={styles.completeBtnText}>
                {isTr ? "Seti Tamamla" : "Complete Set"}
              </Text>
            </Pressable>

            {/* Bu Harekette Tamamlanan Setler */}
            {activeEntry &&
              Array.isArray(activeEntry.sets) &&
              activeEntry.sets.length > 0 && (
                <View
                  style={[
                    styles.loggedBox,
                    {
                      backgroundColor: palette.cardAlt,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>
                    {isTr ? "Kaydedilen Setler" : "Logged Sets"}
                  </Text>
                  {(activeEntry.sets as WorkSet[]).map((s, idx) => {
                    const main =
                      s.sec != null && Number(s.sec) > 0
                        ? `${s.w ? `${s.w} kg · ` : ""}${s.sec} sn`
                        : `${s.w ?? 0} kg × ${s.r ?? 0}`;
                    return (
                      <View
                        key={`live-set-${idx}`}
                        style={[
                          styles.loggedRow,
                          { borderTopColor: palette.border },
                        ]}
                      >
                        <Text
                          style={[styles.setIdx, { color: palette.textMuted }]}
                        >
                          #{idx + 1}
                        </Text>
                        <Text style={[styles.setVal, { color: palette.text }]}>
                          {main}
                        </Text>
                        {s.rir != null && s.rir !== "" && (
                          <Text
                            style={[
                              styles.setMeta,
                              { color: palette.textMuted },
                            ]}
                          >
                            RIR {s.rir}
                          </Text>
                        )}
                        {s.t === "w" && (
                          <View
                            style={[
                              styles.setBadge,
                              {
                                backgroundColor: palette.isDark
                                  ? "#451A03"
                                  : "#FEF3C7",
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.setBadgeText,
                                { color: palette.warning },
                              ]}
                            >
                              {isTr ? "I · Isınma" : "W · Warmup"}
                            </Text>
                          </View>
                        )}
                        {s.t === "d" && (
                          <View
                            style={[
                              styles.setBadge,
                              { backgroundColor: palette.chipBg },
                            ]}
                          >
                            <Text
                              style={[
                                styles.setBadgeText,
                                { color: palette.primary },
                              ]}
                            >
                              D · Drop
                            </Text>
                          </View>
                        )}
                        {s.t === "f" && (
                          <View
                            style={[
                              styles.setBadge,
                              {
                                backgroundColor: palette.isDark
                                  ? "#450A0A"
                                  : "#FEE2E2",
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.setBadgeText,
                                { color: palette.danger },
                              ]}
                            >
                              {isTr ? "F · Tükeniş" : "F · Failure"}
                            </Text>
                          </View>
                        )}
                        <View style={{ flex: 1 }} />
                        <Pressable
                          onPress={() =>
                            confirmDeleteSet(String(activeEntry.id), idx)
                          }
                          hitSlop={10}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={16}
                            color={palette.danger}
                          />
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              )}
          </View>
        )}

        {/* Antrenmanı Bitir / İptal Et */}
        <View style={styles.footerActions}>
          <Pressable
            onPress={confirmFinish}
            style={[
              styles.footerBtn,
              {
                backgroundColor: palette.success,
              },
            ]}
          >
            <Text style={styles.footerBtnText}>
              {isTr ? "Antrenmanı Bitir" : "Finish Workout"}
            </Text>
          </Pressable>
          <Pressable
            onPress={confirmCancel}
            style={[
              styles.footerBtn,
              {
                backgroundColor: palette.card,
                borderWidth: 1,
                borderColor: palette.danger,
              },
            ]}
          >
            <Text style={[styles.footerBtnText, { color: palette.danger }]}>
              {isTr ? "İptal Et" : "Cancel"}
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Kalıcı Alt Dinlenme Sayacı Paneli */}
      <View
        style={[
          styles.restPanel,
          {
            backgroundColor: palette.card,
            borderTopColor: palette.border,
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        {notifGranted === false && (
          <Pressable
            onPress={handleRequestNotif}
            style={[
              styles.notifBanner,
              {
                backgroundColor: palette.isDark ? "#451A03" : "#FEF3C7",
                borderColor: palette.warning,
              },
            ]}
          >
            <Ionicons
              name="notifications-outline"
              size={16}
              color={palette.warning}
            />
            <Text
              style={[
                styles.notifBannerText,
                { color: palette.isDark ? "#FDE68A" : "#92400E" },
              ]}
            >
              {isTr
                ? "Dinlenme bitince bildirim almak için izin ver"
                : "Enable notifications for rest timer alerts"}
            </Text>
          </Pressable>
        )}

        {restRemainingSec > 0 ? (
          <View style={styles.restActiveRow}>
            <View style={styles.restClockWrap}>
              <Ionicons name="timer" size={20} color={palette.primary} />
              <Text style={[styles.restClock, { color: palette.text }]}>
                {formatClock(restRemainingSec)}
              </Text>
            </View>
            <View style={styles.restControls}>
              <Pressable
                onPress={() => adjustRest(-15)}
                style={[styles.restCtrlBtn, { backgroundColor: palette.chipBg }]}
              >
                <Text style={[styles.restCtrlText, { color: palette.text }]}>
                  -15s
                </Text>
              </Pressable>
              <Pressable
                onPress={() => adjustRest(15)}
                style={[styles.restCtrlBtn, { backgroundColor: palette.chipBg }]}
              >
                <Text style={[styles.restCtrlText, { color: palette.text }]}>
                  +15s
                </Text>
              </Pressable>
              <Pressable
                onPress={stopRest}
                style={[styles.restCtrlBtn, { backgroundColor: palette.danger }]}
              >
                <Text style={[styles.restCtrlText, { color: "#FFFFFF" }]}>
                  {isTr ? "Geç" : "Skip"}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.quickRestRow}>
            <Text style={[styles.quickRestLabel, { color: palette.textMuted }]}>
              {isTr ? "Dinlenme:" : "Rest:"}
            </Text>
            {QUICK_RESTS.map(sec => (
              <Pressable
                key={sec}
                onPress={() => startRest(sec)}
                style={[
                  styles.quickRestBtn,
                  {
                    backgroundColor: palette.chipBg,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Text style={[styles.quickRestText, { color: palette.text }]}>
                  {sec}s
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      <ExercisePickerModal
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        onSelect={handleAddExercise}
        selected={activeEx}
        topInset
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  emptyRoot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    padding: 20,
  },
  emptyTitle: { fontSize: 16, fontWeight: "600" },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  topBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  topBtnText: { fontSize: 13, fontWeight: "700" },
  clockWrap: { flexDirection: "row", alignItems: "center", gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  clockText: {
    fontSize: 17,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  stripWrap: { borderBottomWidth: 1, paddingVertical: 10 },
  stripContent: { paddingHorizontal: 14, gap: 8 },
  exChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    maxWidth: 200,
  },
  exChipText: { fontSize: 13, fontWeight: "700", flexShrink: 1 },
  exChipCount: { fontSize: 12, fontWeight: "600" },
  addExChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  addExText: { fontSize: 13, fontWeight: "700" },
  body: { flex: 1 },
  bodyContent: { padding: 14, gap: 14, paddingBottom: 28 },
  doneBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  doneBannerTextWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  doneBannerTitle: { fontSize: 13, fontWeight: "700", flex: 1 },
  doneFinishBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  doneFinishBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  emptyCardTitle: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  emptyCardSub: { fontSize: 13, textAlign: "center" },
  activeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  activeExName: { fontSize: 18, fontWeight: "800" },
  activeProgress: { fontSize: 13, fontWeight: "500" },
  progressBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  progressBadgeText: { fontSize: 13, fontWeight: "800" },
  inputCol: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: "600" },
  stepperRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBtn: {
    width: 56,
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  stepBtnText: { fontSize: 14, fontWeight: "700" },
  numInput: {
    flex: 1,
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    textAlign: "center",
    fontSize: 18,
    fontWeight: "700",
  },
  chipBlock: { gap: 6 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  miniChip: {
    minWidth: 38,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
  },
  typeChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
  miniChipText: { fontSize: 13, fontWeight: "600" },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 11,
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  completeBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
    borderRadius: 12,
  },
  completeBtnText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  loggedBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  loggedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  setIdx: { fontSize: 12, fontWeight: "700", width: 24 },
  setVal: { fontSize: 14, fontWeight: "600" },
  setMeta: { fontSize: 12 },
  setBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  setBadgeText: { fontSize: 11, fontWeight: "700" },
  warmupBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  warmupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  warmupCount: { fontSize: 12, fontWeight: "700" },
  warmChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
  skipWarmBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 9,
  },
  skipWarmBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  footerActions: { flexDirection: "row", gap: 10 },
  footerBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  footerBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  restPanel: {
    borderTopWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 8,
  },
  notifBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  notifBannerText: { fontSize: 12, fontWeight: "600", flex: 1 },
  restActiveRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  restClockWrap: { flexDirection: "row", alignItems: "center", gap: 6 },
  restClock: {
    fontSize: 22,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  restControls: { flexDirection: "row", gap: 8 },
  restCtrlBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  restCtrlText: { fontSize: 13, fontWeight: "700" },
  quickRestRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  quickRestLabel: { fontSize: 13, fontWeight: "600" },
  quickRestBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
  },
  quickRestText: { fontSize: 13, fontWeight: "700" },
});
