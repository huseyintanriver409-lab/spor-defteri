import React, { useCallback, useMemo, useState } from "react";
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
import { useRouter, type Href } from "expo-router";
import { niceDate, parse, ymd } from "@spor-defteri/core/dates";
import { CARDIO, LIB, YOGA } from "@spor-defteri/core/library";
import { resolveExerciseName } from "@spor-defteri/core/names";
import { timedExercise, type WorkSet } from "@spor-defteri/core/training";
import { useAppStore } from "../../src/store/AppStoreContext";
import { createTapGuard } from "../../src/store/tapGuard";
import { ExercisePickerModal } from "../../src/components/ExercisePickerModal";
import { triggerHaptic } from "../../src/notifications/restTimer";

const CARDIO_SET = new Set(LIB[CARDIO] || []);
const YOGA_SET = new Set(LIB[YOGA] || []);

type SetType = "" | "w" | "d" | "f";

function shiftYmd(dateStr: string, deltaDays: number): string {
  const d = parse(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return ymd(d);
}

function parseNum(raw: string): number {
  const normalized = raw.replace(",", ".").trim();
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export default function LogScreen() {
  const {
    state,
    palette,
    lang,
    addManualSet,
    deleteEntrySet,
    startLiveSession,
  } = useAppStore();
  const router = useRouter();
  const isTr = lang === "tr";

  const today = ymd(new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedEx, setSelectedEx] = useState("Bench Press (Barbell)");
  const [pickerVisible, setPickerVisible] = useState(false);

  const [weightStr, setWeightStr] = useState("60");
  const [repsStr, setRepsStr] = useState("10");
  const [secStr, setSecStr] = useState("45");
  const [rir, setRir] = useState<number | null>(2);
  const [setType, setSetType] = useState<SetType>("");
  const [acceptTap] = useState(() => createTapGuard());

  const isTimed = useMemo(() => {
    const resolved = resolveExerciseName(selectedEx);
    const customItem = state.custom.find(c => c.name === selectedEx);
    const isCardio =
      CARDIO_SET.has(selectedEx) ||
      CARDIO_SET.has(resolved) ||
      customItem?.group === CARDIO;
    const isYoga =
      YOGA_SET.has(selectedEx) ||
      YOGA_SET.has(resolved) ||
      customItem?.group === YOGA;
    const pref = state.exPrefs?.[selectedEx]?.timed;
    return timedExercise(
      selectedEx,
      isCardio,
      isYoga,
      typeof pref === "boolean" ? pref : undefined,
    );
  }, [selectedEx, state.custom, state.exPrefs]);

  const lastSetForEx = useMemo<WorkSet | null>(() => {
    let latestTs = -1;
    let found: WorkSet | null = null;
    for (const e of state.entries) {
      if (e.ex !== selectedEx || !Array.isArray(e.sets) || e.sets.length === 0) {
        continue;
      }
      const ts = typeof e.ts === "number" ? e.ts : 0;
      if (ts >= latestTs) {
        latestTs = ts;
        found = e.sets[e.sets.length - 1] as WorkSet;
      }
    }
    return found;
  }, [state.entries, selectedEx]);

  const fillFromLast = useCallback(
    (targetEx?: string) => {
      const ex = targetEx ?? selectedEx;
      let latestTs = -1;
      let found: WorkSet | null = null;
      for (const e of state.entries) {
        if (e.ex !== ex || !Array.isArray(e.sets) || e.sets.length === 0) {
          continue;
        }
        const ts = typeof e.ts === "number" ? e.ts : 0;
        if (ts >= latestTs) {
          latestTs = ts;
          found = e.sets[e.sets.length - 1] as WorkSet;
        }
      }
      if (!found) return;
      if (found.w != null) setWeightStr(String(found.w));
      if (found.sec != null && Number(found.sec) > 0) {
        setSecStr(String(found.sec));
      } else if (found.r != null) {
        setRepsStr(String(found.r));
      }
      setRir(
        found.rir != null && found.rir !== "" ? Number(found.rir) : null,
      );
    },
    [selectedEx, state.entries],
  );

  const handleSelectExercise = (name: string) => {
    setSelectedEx(name);
    fillFromLast(name);
  };

  const adjustWeight = (delta: number) => {
    const next = Math.max(0, Math.round((parseNum(weightStr) + delta) * 100) / 100);
    setWeightStr(String(next));
  };

  const adjustRepsOrSec = (delta: number) => {
    if (isTimed) {
      const next = Math.max(5, Math.round(parseNum(secStr) + delta));
      setSecStr(String(next));
    } else {
      const next = Math.max(1, Math.round(parseNum(repsStr) + delta));
      setRepsStr(String(next));
    }
  };

  const handleSaveSet = () => {
    if (!acceptTap()) return;
    const w = parseNum(weightStr);
    if (isTimed) {
      const sec = Math.max(1, Math.round(parseNum(secStr)));
      addManualSet({
        date: selectedDate,
        ex: selectedEx,
        w,
        sec,
        rir,
        t: setType || undefined,
      });
    } else {
      const r = Math.max(1, Math.round(parseNum(repsStr)));
      addManualSet({
        date: selectedDate,
        ex: selectedEx,
        w,
        r,
        rir,
        t: setType || undefined,
      });
    }
    if (setType === "w") {
      setSetType("");
    }
    triggerHaptic("set", state.prefs?.haptics !== false);
  };

  const handleStartLive = (progId: string | null) => {
    startLiveSession(progId);
    router.push("/live" as Href);
  };

  const dayEntries = useMemo(
    () =>
      state.entries.filter(
        e => e.date === selectedDate && Array.isArray(e.sets) && e.sets.length > 0,
      ),
    [state.entries, selectedDate],
  );

  const confirmDeleteSet = (entryId: string, setIndex: number, exName: string) => {
    Alert.alert(
      isTr ? "Seti Sil" : "Delete Set",
      isTr
        ? `${exName} — #${setIndex + 1} setini silmek istiyor musunuz?`
        : `Delete set #${setIndex + 1} of ${exName}?`,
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

  const setTypeOptions: { value: SetType; label: string }[] = [
    { value: "", label: isTr ? "Normal" : "Normal" },
    { value: "w", label: isTr ? "Isınma" : "Warmup" },
    { value: "d", label: "Drop" },
    { value: "f", label: isTr ? "Tükeniş" : "Failure" },
  ];

  const typeBadgeLabel = (t?: string) => {
    if (t === "w") return isTr ? "Isınma" : "Warmup";
    if (t === "d") return "Drop";
    if (t === "f") return isTr ? "Tükeniş" : "Failure";
    return null;
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: state.live ? 92 : 28 },
        ]}
        keyboardShouldPersistTaps="always"
      >
      {/* 1. Canlı Antrenman Kartı */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={styles.titleRow}>
            <Ionicons name="flash" size={18} color={palette.primary} />
            <Text style={[styles.cardTitle, { color: palette.text }]}>
              {isTr ? "Canlı Antrenman" : "Live Workout"}
            </Text>
          </View>
        </View>

        {state.live ? (
          <Pressable
            onPress={() => router.push("/live" as Href)}
            style={[styles.primaryBtn, { backgroundColor: palette.success }]}
          >
            <Ionicons name="play-circle" size={20} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>
              {isTr ? "Canlı Antrenmana Dön" : "Return to Live Workout"}
            </Text>
          </Pressable>
        ) : (
          <>
            <Pressable
              onPress={() => handleStartLive(null)}
              style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
            >
              <Ionicons name="play" size={18} color={palette.primaryText} />
              <Text
                style={[styles.primaryBtnText, { color: palette.primaryText }]}
              >
                {isTr ? "Serbest Başlat" : "Start Free Workout"}
              </Text>
            </Pressable>

            {state.programs.length > 0 && (
              <View style={styles.progSection}>
                <Text style={[styles.subLabel, { color: palette.textMuted }]}>
                  {isTr ? "Programla Başlat" : "Start from Program"}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.progChips}
                >
                  {state.programs.map(p => (
                    <Pressable
                      key={String(p.id)}
                      onPress={() => handleStartLive(String(p.id))}
                      style={[
                        styles.progChip,
                        {
                          backgroundColor: palette.chipBg,
                          borderColor: palette.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name="list-outline"
                        size={14}
                        color={palette.primary}
                      />
                      <Text
                        style={[styles.progChipText, { color: palette.text }]}
                      >
                        {String(p.customName || p.name || "Program")}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}
          </>
        )}
      </View>

      {/* 2. Elle Kayıt Kartı */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <Text style={[styles.cardTitle, { color: palette.text }]}>
            {isTr ? "Elle Set Kaydı" : "Manual Set Entry"}
          </Text>
          {lastSetForEx && (
            <Pressable
              onPress={() => fillFromLast()}
              style={[
                styles.smallBtn,
                { backgroundColor: palette.chipBg, borderColor: palette.border },
              ]}
            >
              <Ionicons name="refresh" size={13} color={palette.primary} />
              <Text style={[styles.smallBtnText, { color: palette.primary }]}>
                {isTr ? "Son Kayıttan Doldur" : "Fill Last"}
              </Text>
            </Pressable>
          )}
        </View>

        {/* Tarih Seçici */}
        <View
          style={[
            styles.dateRow,
            { backgroundColor: palette.cardAlt, borderColor: palette.border },
          ]}
        >
          <Pressable
            onPress={() => setSelectedDate(d => shiftYmd(d, -1))}
            hitSlop={10}
            style={styles.dateNavBtn}
          >
            <Ionicons name="chevron-back" size={20} color={palette.text} />
          </Pressable>

          <View style={styles.dateCenter}>
            <Text style={[styles.dateText, { color: palette.text }]}>
              {niceDate(selectedDate)}
            </Text>
            {selectedDate !== today && (
              <Pressable onPress={() => setSelectedDate(today)}>
                <Text style={[styles.todayLink, { color: palette.primary }]}>
                  {isTr ? "Bugüne Dön" : "Today"}
                </Text>
              </Pressable>
            )}
          </View>

          <Pressable
            onPress={() => setSelectedDate(d => shiftYmd(d, 1))}
            hitSlop={10}
            style={styles.dateNavBtn}
          >
            <Ionicons name="chevron-forward" size={20} color={palette.text} />
          </Pressable>
        </View>

        {/* Hareket Seçici */}
        <Pressable
          onPress={() => setPickerVisible(true)}
          style={[
            styles.exPickerBtn,
            { backgroundColor: palette.cardAlt, borderColor: palette.border },
          ]}
        >
          <View style={styles.exPickerLeft}>
            <Text style={[styles.fieldHint, { color: palette.textMuted }]}>
              {isTr ? "Hareket" : "Exercise"}
            </Text>
            <Text
              style={[styles.exPickerName, { color: palette.text }]}
              numberOfLines={1}
            >
              {selectedEx}
            </Text>
          </View>
          <Ionicons name="chevron-down" size={20} color={palette.textMuted} />
        </Pressable>

        {/* Ağırlık & Tekrar / Süre */}
        <View style={styles.inputsGrid}>
          <View style={styles.inputCol}>
            <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>
              {isTr ? "Ağırlık (kg)" : "Weight (kg)"}
            </Text>
            <View style={styles.stepperRow}>
              <Pressable
                onPress={() => adjustWeight(-2.5)}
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
                onPress={() => adjustWeight(2.5)}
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
                onPress={() => adjustRepsOrSec(isTimed ? -5 : -1)}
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
                onPress={() => adjustRepsOrSec(isTimed ? 5 : 1)}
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
        </View>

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
                      backgroundColor: active ? palette.primary : palette.chipBg,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.miniChipText,
                      { color: active ? palette.primaryText : palette.text },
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
                  onPress={() => setSetType(opt.value)}
                  style={[
                    styles.typeChip,
                    {
                      backgroundColor: active ? palette.primary : palette.chipBg,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.miniChipText,
                      { color: active ? palette.primaryText : palette.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Kaydet */}
        <Pressable
          onPress={handleSaveSet}
          style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
        >
          <Ionicons name="checkmark-circle" size={19} color={palette.primaryText} />
          <Text style={[styles.primaryBtnText, { color: palette.primaryText }]}>
            {isTr ? "Set Kaydet" : "Save Set"}
          </Text>
        </Pressable>
      </View>

      {/* 3. Seçili Günün Kayıtları */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <Text style={[styles.cardTitle, { color: palette.text }]}>
            {selectedDate === today
              ? isTr
                ? "Bugünün Kayıtları"
                : "Today's Sets"
              : isTr
                ? "Günün Kayıtları"
                : "Day's Sets"}
          </Text>
          <Text style={[styles.countBadge, { color: palette.textMuted }]}>
            {dayEntries.reduce(
              (n, e) => n + (Array.isArray(e.sets) ? e.sets.length : 0),
              0,
            )}{" "}
            set
          </Text>
        </View>

        {dayEntries.length === 0 ? (
          <Text style={[styles.emptyText, { color: palette.textMuted }]}>
            {isTr
              ? "Bu tarihte henüz kayıtlı set yok."
              : "No sets logged for this date yet."}
          </Text>
        ) : (
          <View style={styles.entriesWrap}>
            {dayEntries.map(entry => (
              <View
                key={String(entry.id)}
                style={[
                  styles.entryGroup,
                  {
                    backgroundColor: palette.cardAlt,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Text style={[styles.entryEx, { color: palette.text }]}>
                  {String(entry.ex)}
                </Text>
                {(entry.sets as WorkSet[]).map((s, idx) => {
                  const badge = typeBadgeLabel(s.t);
                  const mainVal =
                    s.sec != null && Number(s.sec) > 0
                      ? `${s.w ? `${s.w} kg · ` : ""}${s.sec} sn`
                      : `${s.w ?? 0} kg × ${s.r ?? 0}`;
                  return (
                    <View
                      key={`${entry.id}-${idx}`}
                      style={[
                        styles.setRow,
                        { borderTopColor: palette.border },
                      ]}
                    >
                      <Text
                        style={[styles.setIdx, { color: palette.textMuted }]}
                      >
                        #{idx + 1}
                      </Text>
                      <Text style={[styles.setVal, { color: palette.text }]}>
                        {mainVal}
                      </Text>
                      {s.rir != null && s.rir !== "" && (
                        <Text
                          style={[styles.setMeta, { color: palette.textMuted }]}
                        >
                          RIR {s.rir}
                        </Text>
                      )}
                      {badge && (
                        <View
                          style={[
                            styles.typePill,
                            { backgroundColor: palette.chipBg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.typePillText,
                              { color: palette.warning },
                            ]}
                          >
                            {badge}
                          </Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }} />
                      <Pressable
                        onPress={() =>
                          confirmDeleteSet(
                            String(entry.id),
                            idx,
                            String(entry.ex),
                          )
                        }
                        hitSlop={10}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={17}
                          color={palette.danger}
                        />
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        )}
      </View>
      </ScrollView>

      <ExercisePickerModal
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        onSelect={handleSelectExercise}
        selected={selectedEx}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, gap: 14 },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  cardTitle: { fontSize: 16, fontWeight: "700" },
  subLabel: { fontSize: 12, fontWeight: "600", marginBottom: 6 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 11,
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  progSection: { marginTop: 2 },
  progChips: { gap: 8 },
  progChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  progChipText: { fontSize: 13, fontWeight: "600" },
  smallBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  smallBtnText: { fontSize: 12, fontWeight: "600" },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  dateNavBtn: { padding: 4 },
  dateCenter: { alignItems: "center", gap: 2 },
  dateText: { fontSize: 14, fontWeight: "600" },
  todayLink: { fontSize: 12, fontWeight: "700" },
  exPickerBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  exPickerLeft: { flex: 1, gap: 2 },
  fieldHint: { fontSize: 11, fontWeight: "600" },
  exPickerName: { fontSize: 15, fontWeight: "700" },
  inputsGrid: { gap: 10 },
  inputCol: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: "600" },
  stepperRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBtn: {
    width: 54,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  stepBtnText: { fontSize: 14, fontWeight: "700" },
  numInput: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    textAlign: "center",
    fontSize: 16,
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
  countBadge: { fontSize: 13, fontWeight: "600" },
  emptyText: { fontSize: 13, textAlign: "center", paddingVertical: 12 },
  entriesWrap: { gap: 10 },
  entryGroup: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  entryEx: { fontSize: 14, fontWeight: "700" },
  setRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  setIdx: { fontSize: 12, fontWeight: "700", width: 24 },
  setVal: { fontSize: 14, fontWeight: "600" },
  setMeta: { fontSize: 12 },
  typePill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  typePillText: { fontSize: 11, fontWeight: "700" },
});
