import React, { useMemo } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { shortDate } from "@spor-defteri/core/dates";
import { t } from "@spor-defteri/core/i18n";
import { useAppStore } from "../../store/AppStoreContext";
import type { ExerciseMeta } from "../../store/exerciseMuscles";
import { records, REP_COLS } from "../../store/progressStats";
import { AppText, ListRow, SectionTitle } from "../ui";
import { Empty } from "./Common";
import { fmt } from "./logic";

function Cells({ cells, header }: { cells: string[]; header?: boolean }) {
  return <View style={styles.cells}>
    {cells.map((value, i) => <AppText key={i} variant={header ? "eyebrow" : "semi"}
      numberOfLines={1} adjustsFontSizeToFit style={styles.cell}>{value}</AppText>)}
  </View>;
}

export function Records({ meta, bottom, open }: {
  meta: ExerciseMeta; bottom: number; open: (ex: string) => void;
}) {
  const { state, lang, palette } = useAppStore();
  const { rows, events } = useMemo(() => records(state, meta), [state, meta, lang]);
  if (!state.entries.length) return <Empty />;
  if (!rows.length) return <AppText variant="muted">{t("stats.no_records")}</AppText>;
  const headers = [...REP_COLS.map(n => t("stats.rep_col", { n: fmt(n) })), t("stats.th_1rm")];
  return <FlatList data={rows} keyExtractor={item => item.ex} contentContainerStyle={{ paddingBottom: bottom }}
    stickyHeaderIndices={[0]} ListHeaderComponent={<View style={{ backgroundColor: palette.bg, paddingVertical: 8 }}>
      <Cells cells={headers} header />
    </View>}
    renderItem={({ item }) => {
      const cells = [...REP_COLS.map(n => item.reps[n]), item.e1].map(v => v ? fmt(v) : "–");
      const label = [item.ex, ...cells.map((v, i) => `${headers[i]} ${v}`)].join(", ");
      return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => open(item.ex)}
        style={({ pressed }) => [styles.line, { borderColor: palette.border, backgroundColor: pressed ? palette.soft : palette.bg }]}>
        <AppText variant="semi">{item.ex}</AppText>
        <Cells cells={cells} />
      </Pressable>;
    }}
    ListFooterComponent={events.length ? <View style={{ marginTop: 20 }}>
      <SectionTitle label={t("html.recent_title")} />
      {events.map(({ date, ex, w, prev }, i) => <ListRow key={i} title={ex} subtitle={shortDate(date)}
        onPress={() => open(ex)} right={<AppText variant="semi">{fmt(prev)} → {t("stats.kg_val", { n: fmt(w) })}</AppText>} />)}
    </View> : undefined} />;
}

const styles = StyleSheet.create({
  cells: { flexDirection: "row", gap: 3 },
  cell: { flex: 1, fontSize: 13, textAlign: "center", fontVariant: ["tabular-nums"] },
  line: { minHeight: 58, paddingVertical: 10, borderTopWidth: 1, gap: 6 },
});
