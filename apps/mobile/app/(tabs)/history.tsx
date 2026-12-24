import { planOccurrences } from "@spor-defteri/core/plan";
import { createExerciseMeta } from "../../src/store/exerciseMuscles";
import { setText } from "../../src/store/setText";
import { streakNow } from "../../src/store/homeSummary";
import { useFocusedNow } from "../../src/components/progress/useFocusedNow";
import React, { useMemo, useState } from "react";
import {
    Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { showAlert } from "../../src/components/showAlert";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter, type Href } from "expo-router";
import { MONTHS_LONG, niceDate, pad, ymd } from "@spor-defteri/core/dates";
import { fmtNum, t } from "@spor-defteri/core/i18n";
import { volume, type WorkSet } from "@spor-defteri/core/training";
import { useAppStore } from "../../src/store/AppStoreContext";
import {
  AppText,
  Button,
  Card,
  IconButton,
  Input,
  ListRow,
  SectionTitle,
} from "../../src/components/ui";
import { fonts, fontSize, radius, space, TOUCH } from "../../src/theme";

const WEEKDAY_KEYS = [
  "programs.wd_mo",
  "programs.wd_tu",
  "programs.wd_we",
  "programs.wd_th",
  "programs.wd_fr",
  "programs.wd_sa",
  "programs.wd_su",
] as const;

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

function formatDuration(mins: number): string {
  if (mins <= 0) return "—";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} ${t("log.u_min")}`;
  if (m === 0) return `${h} ${t("mobile.u_hour")}`;
  return `${h} ${t("mobile.u_hour")} ${m} ${t("mobile.u_min_short")}`;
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
    deleteEntrySet,
    updateSessionDuration,
    deleteSessionDuration,
  } = useAppStore();

  const router = useRouter();
  const now = new Date(useFocusedNow("day"));
  const today = ymd(now);
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0..11
  const [selectedDate, setSelectedDate] = useState(today);

  const streak = useMemo(() => streakNow(state, now), [state, today]);
  const planned = useMemo(() => {
    const first = ymd(new Date(viewYear, viewMonth, 1));
    const last = ymd(new Date(viewYear, viewMonth + 1, 0));
    const rows = planOccurrences(state.plan, state.programs as { id: string }[], first, last);
    const done = new Set(state.entries.map(e => e.date));
    return new Set(rows.map(row => row.date).filter(d => d >= today && !done.has(d)));
  }, [state.plan, state.programs, state.entries, viewYear, viewMonth, today]);
  const meta = useMemo(() => createExerciseMeta(state), [state]);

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

  // Ay takvimi hücreleri (Pazartesi başlangıçlı, 7'li hafta satırları)
  const calendarWeeks = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const leadingBlanks = (first.getDay() + 6) % 7; // Pzt=0 .. Paz=6
    const cells: (string | null)[] = [];
    for (let i = 0; i < leadingBlanks; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(`${viewYear}-${pad(viewMonth + 1)}-${pad(d)}`);
    }
    while (cells.length % 7 !== 0) cells.push(null);
    const weeks: (string | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      weeks.push(cells.slice(i, i + 7));
    }
    return weeks;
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

  // Gelecek gün ve kaydı yoksa "Hareketler" bölümü çizilmez
  const showMoves = dayEntries.length > 0 || selectedDate <= today;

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
        (acc, e) => acc + (meta.isCardio(String(e.ex)) ? 0 : volume((e.sets as WorkSet[]) || [])),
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
      showAlert(
        t("mobile.invalid_duration"),
        t("mobile.duration_range_err"),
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
    showAlert(
      t("mobile.del_duration_only"),
      t("history.confirm_delete_duration"),
      [
        { text: t("app.cancel"), style: "cancel" },
        {
          text: t("history.delete_duration"),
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
    showAlert(
      t("log.delete_set"),
      t("mobile.confirm_del_set", { ex: exName, n: setIndex + 1 }),
      [
        { text: t("app.cancel"), style: "cancel" },
        {
          text: t("app.delete"),
          style: "destructive",
          onPress: () => {
            deleteEntrySet(entryId, setIndex);
          },
        },
      ],
    );
  };

  const weekdays = WEEKDAY_KEYS.map(k => t(k));

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.bg }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: state.live ? 92 : 28 },
      ]}
    >
      {/* Takvim Kartı */}
      <Card style={styles.calCard}>
        <View style={styles.monthHeader}>
          <IconButton
            icon="chevron-back"
            accessibilityLabel={t("html.prev_month_title")}
            onPress={prevMonth}
            color={palette.text}
            iconSize={22}
          />
          <AppText variant="semi" style={styles.monthTitle}>
            {MONTHS_LONG[viewMonth]} {viewYear}
          </AppText>
          <IconButton
            icon="chevron-forward"
            accessibilityLabel={t("html.next_month_title")}
            onPress={nextMonth}
            color={palette.text}
            iconSize={22}
          />
        </View>

        <View style={styles.weekRow}>
          {weekdays.map((w, i) => (
            <AppText
              key={WEEKDAY_KEYS[i]}
              variant="eyebrow"
              style={styles.weekLabel}
            >
              {w}
            </AppText>
          ))}
        </View>

        <View style={styles.grid}>
          {calendarWeeks.map((week, weekIdx) => (
            <View key={`week-${weekIdx}`} style={styles.gridRow}>
              {week.map((dateStr, dayIdx) => {
                if (!dateStr) {
                  return (
                    <View
                      key={`blank-${weekIdx}-${dayIdx}`}
                      style={styles.dayCell}
                    />
                  );
                }
                const dayNum = Number(dateStr.slice(8, 10));
                const setsCount = setsByDate.get(dateStr) ?? 0;
                const tier = intensityLevel(setsCount);
                const scheduled = planned.has(dateStr);
                const isSelected = dateStr === selectedDate;
                const isToday = dateStr === today;

                return (
                  <Pressable
                    key={dateStr}
                    onPress={() => setSelectedDate(dateStr)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`${dayNum} ${MONTHS_LONG[viewMonth]}${isToday ? `, ${t("history.today")}` : ""}${scheduled ? ", " + t("html.legend_planned") : ""}${setsCount ? ", " + t("html.legend_done") : ""}`}
                    style={({ pressed }) => [
                      styles.dayCell,
                      {
                        backgroundColor: isSelected
                          ? palette.primary
                          : pressed
                            ? palette.card3
                            : tier > 0
                              ? palette.cardAlt
                              : "transparent",
                        borderColor: isSelected
                          ? palette.primary
                          : isToday
                            ? palette.text
                            : "transparent",
                      },
                    ]}
                  >
                    <AppText
                      variant={isSelected || isToday ? "semi" : "body"}
                      style={[
                        styles.dayNum,
                        {
                          color: isSelected ? palette.primaryText : palette.text,
                        },
                      ]}
                    >
                      {dayNum}
                    </AppText>
                    {scheduled && <View style={[styles.planMark,
                      { borderColor: isSelected ? palette.primaryText : palette.primary }]} />}
                    {setsCount > 0 && (
                      <View
                        style={[
                          styles.loggedIndicator,
                          {
                            backgroundColor: isSelected
                              ? palette.primaryText
                              : palette.text,
                            width: tier >= 3 ? 14 : 6,
                          },
                        ]}
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        <View style={styles.legend}>
          <AppText variant="small">━ {t("html.legend_done")}</AppText>
          <AppText variant="small" style={{ color: palette.primary }}>◇ {t("html.legend_planned")}</AppText>
        </View>
      </Card>

      {/* Seçili Gün Özeti */}
      <SectionTitle label={niceDate(selectedDate)} style={styles.sectionTop} />
      <Card style={styles.summaryCard}>
        <View style={styles.statsRow}>
          <View style={styles.statCol}>
            <AppText variant="number" style={styles.statNum} numberOfLines={1}>
              {totalSets}
            </AppText>
            <AppText variant="eyebrow" numberOfLines={1}>
              {t("mobile.total_sets")}
            </AppText>
          </View>

          <View
            style={[
              styles.statCol,
              styles.statColDivider,
              { borderLeftColor: palette.border },
            ]}
          >
            <AppText variant="number" style={styles.statNum} numberOfLines={1}>
              {fmtNum(Math.round(totalVolume))}
              <AppText variant="eyebrow"> {t("log.u_kg")}</AppText>
            </AppText>
            <AppText variant="eyebrow" numberOfLines={1}>
              {t("html.metric_volume")}
            </AppText>
          </View>

          <Pressable
            onPress={() => {
              if (daySessions.length > 0) {
                openDurationEditor(daySessions[0]);
              }
            }}
            disabled={daySessions.length === 0}
            accessibilityRole="button"
            accessibilityLabel={t("mobile.session_duration")}
            accessibilityState={{ disabled: daySessions.length === 0 }}
            style={({ pressed }) => [
              styles.statCol,
              styles.statColDivider,
              { borderLeftColor: palette.border },
              pressed && daySessions.length > 0 && { backgroundColor: palette.cardAlt },
            ]}
          >
            <AppText
              variant="number"
              style={[
                styles.statNum,
                styles.statNumDur,
                hasLongSessionWarning && { color: palette.danger },
              ]}
              numberOfLines={1}
            >
              {formatDuration(totalDurationMins)}
            </AppText>
            <View style={styles.durationLabelRow}>
              <AppText
                variant="eyebrow"
                style={[
                  styles.durLabel,
                  hasLongSessionWarning && { color: palette.danger },
                ]}
                numberOfLines={1}
              >
                {t("history.duration")}
              </AppText>
              {daySessions.length > 0 && (
                <Ionicons
                  name="create-outline"
                  size={14}
                  color={
                    hasLongSessionWarning ? palette.danger : palette.textMuted
                  }
                />
              )}
            </View>
          </Pressable>
        </View>

        {/* 6+ Saat (360+ dk) Uyarısı */}
        {hasLongSessionWarning && (
          <View
            style={[
              styles.warnRow,
              { borderTopColor: palette.border },
            ]}
          >
            <Ionicons name="alert-circle-outline" size={18} color={palette.danger} />
            <AppText variant="small" style={[styles.warnText, { color: palette.danger }]}>
              {t("history.long_duration")}
            </AppText>
          </View>
        )}

        {/* Birden fazla seans varsa düz satırlarla listele */}
        {daySessions.length > 1 && (
          <View style={[styles.multiSessions, { borderTopColor: palette.border }]}>
            {daySessions.map((s, idx) => {
              const long = durationMinutes(s) >= 360;
              return (
                <ListRow
                  key={s.id}
                  divider={idx > 0}
                  title={`${t("mobile.session_n", { n: idx + 1 })}: ${formatDuration(durationMinutes(s))}`}
                  onPress={() => openDurationEditor(s)}
                  right={
                    <Ionicons
                      name="create-outline"
                      size={16}
                      color={long ? palette.danger : palette.textMuted}
                    />
                  }
                />
              );
            })}
          </View>
        )}
      </Card>

      {/* O Günkü Hareketler ve Setler */}
      {showMoves && (
        <SectionTitle label={t("bodymap.moves")} style={styles.sectionTop} />
      )}
      {showMoves && (
      <Card style={styles.entriesCard}>
        {selectedDate <= today && (
          <Button variant="secondary" icon="add" label={t("mhome.add")}
            onPress={() => router.push(`/log?date=${selectedDate}` as Href)}
            style={styles.emptyAction} />
        )}
        {dayEntries.length > 0 && (
          <View>
            {dayEntries.map((entry, entryIdx) => (
              <View
                key={String(entry.id)}
                style={[
                  styles.entrySection,
                  entryIdx > 0 && {
                    borderTopWidth: 1,
                    borderTopColor: palette.line2,
                    paddingTop: space.md,
                    marginTop: space.sm,
                  },
                ]}
              >
                <AppText variant="semi" style={styles.entryEx}>
                  {String(entry.ex)}
                </AppText>
                {(entry.sets as WorkSet[]).map((s, idx) => {
                  const main = setText(s, meta.isCardio(String(entry.ex)));
                  const metaParts: string[] = [];
                  if (s.rir != null && s.rir !== "") {
                    metaParts.push(`${t("live.rir")} ${s.rir}`);
                  }
                  if (s.t === "w") metaParts.push(t("live.warmup"));
                  if (s.t === "d") metaParts.push(t("live.type_drop"));
                  if (s.t === "f") metaParts.push(t("live.type_failure"));

                  return (
                    <ListRow
                      key={`${entry.id}-${idx}`}
                      divider={idx > 0}
                      title={`#${idx + 1}  ${main}`}
                      subtitle={
                        metaParts.length > 0 ? metaParts.join(" · ") : undefined
                      }
                      style={styles.setListRow}
                      right={
                        <IconButton
                          icon="trash-outline"
                          iconSize={18}
                          color={palette.danger}
                          accessibilityLabel={t("log.delete_set")}
                          onPress={() =>
                            confirmDeleteSet(
                              String(entry.id),
                              idx,
                              String(entry.ex),
                            )
                          }
                        />
                      }
                    />
                  );
                })}
              </View>
            ))}
          </View>
        )}
      </Card>
      )}

      {streak && <Card style={{ gap: space.md }}>
        <View style={styles.legend}>
          <Ionicons name="flame" size={24} color={palette.primary} />
          <AppText variant="semi">{t("streak.count_streak", { n: streak.count, adj: t("streak.adj_" + streak.kind) })}</AppText>
        </View>
        <View style={styles.legend}>
          <AppText variant="small">{t("streak.longest", { n: streak.best,
            unit: t("streak.unit_" + streak.kind + (streak.best === 1 ? "_one" : "")) })}</AppText>
          <AppText variant="small">{t("mhome.freezes", { left: streak.freezesLeft, max: streak.freezes })}</AppText>
        </View>
        <View style={styles.legend}>
          {streak.badges.map(b => {
            const earned = streak.earned.includes(b);
            return <View key={b} accessible accessibilityRole="image"
              accessibilityLabel={t("streak.badge_title", { b, adj: t("streak.adj_" + streak.kind) })}
              accessibilityState={{ selected: earned }} style={{ alignItems: "center" }}>
              <Ionicons name={earned ? "ribbon" : "ribbon-outline"} size={24}
                color={earned ? palette.primary : palette.textMuted} />
              <AppText variant="small">{b}</AppText>
            </View>;
          })}
        </View>
      </Card>}

      {/* Süre Düzenleme Modalı */}
      <Modal
        visible={editSession !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditSession(null)}
      >
        <View style={[styles.modalOverlay, { backgroundColor: palette.overlay }]}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <AppText variant="semi" style={styles.modalTitle}>
              {t("mobile.edit_session_duration")}
            </AppText>

            <Input
              label={t("mobile.duration_hint")}
              value={durationInput}
              onChangeText={setDurationInput}
              keyboardType="number-pad"
              placeholder="60"
              style={styles.modalInput}
            />

            <View style={styles.modalRow}>
              <Button
                label={t("app.cancel")}
                variant="secondary"
                onPress={() => setEditSession(null)}
                style={styles.modalBtn}
              />
              <Button
                label={t("live.save")}
                variant="primary"
                onPress={handleSaveDuration}
                style={styles.modalBtn}
              />
            </View>

            <Button
              label={t("mobile.del_duration_only")}
              variant="danger"
              icon="trash-outline"
              onPress={handleDeleteOnlyDuration}
            />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingTop: space.md },
  sectionTop: { marginTop: space.md },
  calCard: { gap: space.sm, marginBottom: 0, paddingHorizontal: space.xs },
  monthHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  monthTitle: { fontSize: fontSize.xl },
  weekRow: {
    flexDirection: "row",
  },
  weekLabel: {
    flex: 1,
    textAlign: "center",
    fontSize: fontSize.caption,
  },
  grid: {
    width: "100%",
  },
  gridRow: {
    flexDirection: "row",
  },
  planMark: { position: "absolute", right: 4, top: 4, width: 7, height: 7,
    borderWidth: 1.5, transform: [{ rotate: "45deg" }] },
  legend: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: space.md },
  dayCell: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH,
    borderWidth: 1.5,
    borderColor: "transparent",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  dayNum: {
    fontSize: fontSize.small,
    fontVariant: ["tabular-nums"],
  },
  loggedIndicator: {
    height: 2,
  },
  summaryCard: {
    gap: space.md,
    marginBottom: 0,
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  statCol: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
    justifyContent: "center",
    gap: 2,
  },
  statColDivider: {
    borderLeftWidth: 1,
  },
  statNum: {
    fontSize: 24,
    lineHeight: 28,
  },
  statNumDur: {
    fontSize: 20,
    lineHeight: 26,
  },
  durationLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  durLabel: {
    flexShrink: 1,
  },
  warnRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingTop: space.md,
    borderTopWidth: 1,
  },
  warnText: {
    flex: 1,
  },
  multiSessions: {
    borderTopWidth: 1,
    paddingTop: space.xs,
  },
  entriesCard: {
    paddingVertical: space.md,
  },
  emptyAction: {
    alignSelf: "center",
  },
  entrySection: {
    gap: space.xs,
  },
  entryEx: {
    paddingBottom: space.xs,
  },
  setListRow: {
    paddingVertical: space.xs,
  },
  modalOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: space.lg,
  },
  modalCard: {
    width: "100%",
    maxWidth: 380,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space.lg,
    gap: space.md,
  },
  modalTitle: {
    fontSize: fontSize.xl,
  },
  modalInput: {
    fontFamily: fonts.semi,
    fontSize: fontSize.xl,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  modalRow: {
    flexDirection: "row",
    gap: space.sm,
  },
  modalBtn: {
    flex: 1,
  },
});
