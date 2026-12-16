import React, { useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { MONTHS_LONG, niceDate, pad, ymd } from "@spor-defteri/core/dates";
import { fmtNum } from "@spor-defteri/core/i18n";
import { volume, type WorkSet } from "@spor-defteri/core/training";
import { useAppStore } from "../../src/store/AppStoreContext";

const WEEKDAYS_TR = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const WEEKDAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface SessionRecord {
  id: string;
  date: string;
  start: number;
  end: number;
  prog?: string | null;
}

function durationMinutes(s: SessionRecord): number {
  if (typeof s.start !== "number" || typeof s.end !== "number") return 0;
  return Math.max(0, Math.round((s.end - s.start) / 60_000));
}

function formatDuration(mins: number, isTr: boolean): string {
  if (mins <= 0) return "—";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} ${isTr ? "dk" : "min"}`;
  if (m === 0) return `${h} ${isTr ? "sa" : "h"}`;
  return `${h} ${isTr ? "sa" : "h"} ${m} ${isTr ? "dk" : "m"}`;
}

function intensityLevel(sets: number): 0 | 1 | 2 | 3 | 4 {
  if (sets <= 0) return 0;
  if (sets <= 4) return 1;
  if (sets <= 10) return 2;
  if (sets <= 18) return 3;
  return 4;
}

export default function HistoryScreen() {
  const {
    state,
    palette,
    lang,
    deleteEntrySet,
    updateSessionDuration,
    deleteSessionDuration,
  } = useAppStore();
  const isTr = lang === "tr";

  const now = new Date();
  const today = ymd(now);
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0..11
  const [selectedDate, setSelectedDate] = useState(today);

  // Süre düzenleme modalı
  const [editSession, setEditSession] = useState<SessionRecord | null>(null);
  const [durationInput, setDurationInput] = useState("");

  // Günlük toplam set haritası
  const setsByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of state.entries) {
      if (typeof e.date !== "string" || !Array.isArray(e.sets)) continue;
      map.set(e.date, (map.get(e.date) ?? 0) + e.sets.length);
    }
    return map;
  }, [state.entries]);

  // Ay takvimi hücreleri (Pazartesi başlangıçlı)
  const calendarCells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const leadingBlanks = (first.getDay() + 6) % 7; // Pzt=0 .. Paz=6
    const cells: (string | null)[] = [];
    for (let i = 0; i < leadingBlanks; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(`${viewYear}-${pad(viewMonth + 1)}-${pad(d)}`);
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear(y => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth(m => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear(y => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth(m => m + 1);
    }
  };

  const dayEntries = useMemo(
    () =>
      state.entries.filter(
        e => e.date === selectedDate && Array.isArray(e.sets) && e.sets.length > 0,
      ),
    [state.entries, selectedDate],
  );

  const daySessions = useMemo<SessionRecord[]>(
    () =>
      state.sessions.filter(
        (s): s is SessionRecord =>
          s.date === selectedDate &&
          typeof s.id === "string" &&
          typeof s.start === "number" &&
          typeof s.end === "number",
      ),
    [state.sessions, selectedDate],
  );

  const totalSets = useMemo(
    () =>
      dayEntries.reduce(
        (acc, e) => acc + (Array.isArray(e.sets) ? e.sets.length : 0),
        0,
      ),
    [dayEntries],
  );

  const totalVolume = useMemo(
    () =>
      dayEntries.reduce(
        (acc, e) => acc + volume((e.sets as WorkSet[]) || []),
        0,
      ),
    [dayEntries],
  );

  const totalDurationMins = useMemo(
    () => daySessions.reduce((acc, s) => acc + durationMinutes(s), 0),
    [daySessions],
  );

  const hasLongSessionWarning = useMemo(
    () =>
      totalDurationMins >= 360 ||
      daySessions.some(s => durationMinutes(s) >= 360),
    [totalDurationMins, daySessions],
  );

  const openDurationEditor = (session: SessionRecord) => {
    setEditSession(session);
    setDurationInput(String(Math.max(1, durationMinutes(session))));
  };

  const handleSaveDuration = () => {
    if (!editSession) return;
    const mins = Math.round(Number(durationInput.trim()));
    if (!Number.isFinite(mins) || mins < 1 || mins > 720) {
      Alert.alert(
        isTr ? "Geçersiz Süre" : "Invalid Duration",
        isTr
          ? "Süre 1 ile 720 dakika arasında olmalıdır."
          : "Duration must be between 1 and 720 minutes.",
      );
      return;
    }
    const ok = updateSessionDuration(editSession.id, mins);
    if (ok) {
      setEditSession(null);
    }
  };

  const handleDeleteOnlyDuration = () => {
    if (!editSession) return;
    const target = editSession;
    Alert.alert(
      isTr ? "Yalnız Süreyi Sil" : "Delete Duration Only",
      isTr
        ? "Bu seansın süre kaydı silinecek; o günkü tüm set kayıtlarınız korunacaktır. Devam edilsin mi?"
        : "Only the session duration will be removed; all your logged sets for this day will be preserved. Continue?",
      [
        { text: isTr ? "Vazgeç" : "Cancel", style: "cancel" },
        {
          text: isTr ? "Süreyi Sil" : "Delete Duration",
          style: "destructive",
          onPress: () => {
            deleteSessionDuration(target.id);
            setEditSession(null);
          },
        },
      ],
    );
  };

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

  const tierColors = palette.isDark
    ? ["transparent", "#1E3A5F", "#1D4ED8", "#2563EB", "#22C55E"]
    : ["transparent", "#DBEAFE", "#93C5FD", "#3B82F6", "#16A34A"];

  const weekdays = isTr ? WEEKDAYS_TR : WEEKDAYS_EN;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.bg }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: state.live ? 92 : 28 },
      ]}
    >
      {/* Takvim Kartı */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <View style={styles.monthHeader}>
          <Pressable onPress={prevMonth} hitSlop={10} style={styles.monthNavBtn}>
            <Ionicons name="chevron-back" size={22} color={palette.text} />
          </Pressable>
          <Text style={[styles.monthTitle, { color: palette.text }]}>
            {MONTHS_LONG[viewMonth]} {viewYear}
          </Text>
          <Pressable onPress={nextMonth} hitSlop={10} style={styles.monthNavBtn}>
            <Ionicons name="chevron-forward" size={22} color={palette.text} />
          </Pressable>
        </View>

        <View style={styles.weekRow}>
          {weekdays.map(w => (
            <Text
              key={w}
              style={[styles.weekLabel, { color: palette.textMuted }]}
            >
              {w}
            </Text>
          ))}
        </View>

        <View style={styles.grid}>
          {calendarCells.map((dateStr, idx) => {
            if (!dateStr) {
              return <View key={`blank-${idx}`} style={styles.dayCell} />;
            }
            const dayNum = Number(dateStr.slice(8, 10));
            const setsCount = setsByDate.get(dateStr) ?? 0;
            const tier = intensityLevel(setsCount);
            const isSelected = dateStr === selectedDate;
            const isToday = dateStr === today;

            return (
              <Pressable
                key={dateStr}
                onPress={() => setSelectedDate(dateStr)}
                style={[
                  styles.dayCell,
                  {
                    backgroundColor: isSelected
                      ? palette.primary
                      : tier > 0
                        ? tierColors[tier]
                        : "transparent",
                    borderColor: isToday
                      ? palette.warning
                      : isSelected
                        ? palette.primary
                        : "transparent",
                    borderWidth: isToday || isSelected ? 1.5 : 0,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dayNum,
                    {
                      color: isSelected
                        ? "#FFFFFF"
                        : tier >= 3
                          ? "#FFFFFF"
                          : palette.text,
                      fontWeight: isSelected || isToday ? "800" : "600",
                    },
                  ]}
                >
                  {dayNum}
                </Text>
                {setsCount > 0 && (
                  <View
                    style={[
                      styles.intensityDot,
                      {
                        backgroundColor: isSelected
                          ? "#FFFFFF"
                          : tier >= 3
                            ? "rgba(255,255,255,0.85)"
                            : palette.primary,
                      },
                    ]}
                  />
                )}
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Seçili Gün Özeti */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <Text style={[styles.cardTitle, { color: palette.text }]}>
          {niceDate(selectedDate)}
        </Text>

        <View style={styles.statsRow}>
          <View
            style={[
              styles.statBox,
              { backgroundColor: palette.cardAlt, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.statLabel, { color: palette.textMuted }]}>
              {isTr ? "Toplam Set" : "Total Sets"}
            </Text>
            <Text style={[styles.statVal, { color: palette.text }]}>
              {totalSets}
            </Text>
          </View>

          <View
            style={[
              styles.statBox,
              { backgroundColor: palette.cardAlt, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.statLabel, { color: palette.textMuted }]}>
              {isTr ? "Hacim" : "Volume"}
            </Text>
            <Text style={[styles.statVal, { color: palette.text }]}>
              {fmtNum(Math.round(totalVolume))} kg
            </Text>
          </View>

          <Pressable
            onPress={() => {
              if (daySessions.length > 0) {
                openDurationEditor(daySessions[0]);
              }
            }}
            disabled={daySessions.length === 0}
            style={[
              styles.statBox,
              {
                backgroundColor: hasLongSessionWarning
                  ? palette.isDark
                    ? "#451A03"
                    : "#FEF3C7"
                  : palette.cardAlt,
                borderColor: hasLongSessionWarning
                  ? palette.warning
                  : palette.border,
              },
            ]}
          >
            <View style={styles.durationLabelRow}>
              <Text
                style={[
                  styles.statLabel,
                  {
                    color: hasLongSessionWarning
                      ? palette.warning
                      : palette.textMuted,
                  },
                ]}
              >
                {isTr ? "Seans Süresi" : "Duration"}
              </Text>
              {daySessions.length > 0 && (
                <Ionicons
                  name="create-outline"
                  size={13}
                  color={
                    hasLongSessionWarning ? palette.warning : palette.primary
                  }
                />
              )}
            </View>
            <Text
              style={[
                styles.statVal,
                {
                  color: hasLongSessionWarning ? palette.warning : palette.text,
                },
              ]}
            >
              {formatDuration(totalDurationMins, isTr)}
            </Text>
          </Pressable>
        </View>

        {/* 6+ Saat (360+ dk) Uyarısı */}
        {hasLongSessionWarning && (
          <View
            style={[
              styles.warnBox,
              {
                backgroundColor: palette.isDark ? "#451A03" : "#FEF3C7",
                borderColor: palette.warning,
              },
            ]}
          >
            <Ionicons name="warning" size={18} color={palette.warning} />
            <Text
              style={[
                styles.warnText,
                { color: palette.isDark ? "#FDE68A" : "#92400E" },
              ]}
            >
              {isTr
                ? "6 saat (360 dk) üzeri seans süresi görünüyor. Açık unutulmuş olabilir — düzeltmek için süre kartına dokunun."
                : "Session duration exceeds 6 hours (360 min). It may have been left running — tap the duration card to edit."}
            </Text>
          </View>
        )}

        {/* Birden fazla seans varsa listele */}
        {daySessions.length > 1 && (
          <View style={styles.multiSessions}>
            {daySessions.map((s, idx) => (
              <Pressable
                key={s.id}
                onPress={() => openDurationEditor(s)}
                style={[
                  styles.sessionPill,
                  {
                    backgroundColor: palette.cardAlt,
                    borderColor:
                      durationMinutes(s) >= 360
                        ? palette.warning
                        : palette.border,
                  },
                ]}
              >
                <Text style={[styles.sessionPillText, { color: palette.text }]}>
                  {isTr ? `Seans #${idx + 1}` : `Session #${idx + 1}`}:{" "}
                  {formatDuration(durationMinutes(s), isTr)}
                </Text>
                <Ionicons
                  name="create-outline"
                  size={15}
                  color={palette.primary}
                />
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {/* O Günkü Hareketler ve Setler */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <Text style={[styles.cardTitle, { color: palette.text }]}>
          {isTr ? "Hareketler" : "Exercises"}
        </Text>

        {dayEntries.length === 0 ? (
          <Text style={[styles.emptyText, { color: palette.textMuted }]}>
            {isTr
              ? "Bu günde kayıtlı antrenman bulunmuyor."
              : "No workout logged on this day."}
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
                  const main =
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
                        {main}
                      </Text>
                      {s.rir != null && s.rir !== "" && (
                        <Text
                          style={[styles.setMeta, { color: palette.textMuted }]}
                        >
                          RIR {s.rir}
                        </Text>
                      )}
                      {s.t === "w" && (
                        <Text
                          style={[styles.setMeta, { color: palette.warning }]}
                        >
                          {isTr ? "Isınma" : "Warmup"}
                        </Text>
                      )}
                      {s.t === "d" && (
                        <Text
                          style={[styles.setMeta, { color: palette.warning }]}
                        >
                          Drop
                        </Text>
                      )}
                      {s.t === "f" && (
                        <Text
                          style={[styles.setMeta, { color: palette.danger }]}
                        >
                          {isTr ? "Tükeniş" : "Failure"}
                        </Text>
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
                          size={16}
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

      {/* Süre Düzenleme Modalı */}
      <Modal
        visible={editSession !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditSession(null)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: palette.text }]}>
              {isTr ? "Seans Süresini Düzenle" : "Edit Session Duration"}
            </Text>
            <Text style={[styles.modalSub, { color: palette.textMuted }]}>
              {isTr
                ? "Dakika cinsinden yeni süreyi girin (1–720 dk)."
                : "Enter new duration in minutes (1–720 min)."}
            </Text>

            <TextInput
              value={durationInput}
              onChangeText={setDurationInput}
              keyboardType="number-pad"
              placeholder="60"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.modalInput,
                {
                  backgroundColor: palette.cardAlt,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />

            <View style={styles.modalRow}>
              <Pressable
                onPress={() => setEditSession(null)}
                style={[styles.modalBtn, { backgroundColor: palette.chipBg }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.text }]}>
                  {isTr ? "Vazgeç" : "Cancel"}
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSaveDuration}
                style={[styles.modalBtn, { backgroundColor: palette.primary }]}
              >
                <Text style={[styles.modalBtnText, { color: "#FFFFFF" }]}>
                  {isTr ? "Kaydet" : "Save"}
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={handleDeleteOnlyDuration}
              style={[
                styles.deleteDurBtn,
                { borderColor: palette.danger },
              ]}
            >
              <Ionicons name="trash-outline" size={16} color={palette.danger} />
              <Text style={[styles.deleteDurText, { color: palette.danger }]}>
                {isTr ? "Yalnız Süreyi Sil" : "Delete Duration Only"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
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
  cardTitle: { fontSize: 16, fontWeight: "700" },
  monthHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  monthNavBtn: { padding: 4 },
  monthTitle: { fontSize: 16, fontWeight: "800" },
  weekRow: {
    flexDirection: "row",
  },
  weekLabel: {
    flex: 1,
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  dayCell: {
    width: "14.2857%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    gap: 2,
  },
  dayNum: { fontSize: 13 },
  intensityDot: { width: 5, height: 5, borderRadius: 2.5 },
  statsRow: { flexDirection: "row", gap: 8 },
  statBox: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  durationLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  statLabel: { fontSize: 11, fontWeight: "600" },
  statVal: { fontSize: 15, fontWeight: "800" },
  warnBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  warnText: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: "600" },
  multiSessions: { gap: 6 },
  sessionPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
  },
  sessionPillText: { fontSize: 13, fontWeight: "600" },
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
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  modalSub: { fontSize: 13 },
  modalInput: {
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  modalRow: { flexDirection: "row", gap: 10 },
  modalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  modalBtnText: { fontSize: 14, fontWeight: "700" },
  deleteDurBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 4,
  },
  deleteDurText: { fontSize: 13, fontWeight: "700" },
});
