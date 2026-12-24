import React, { useMemo, useState } from "react";
import { FlatList, ScrollView, View } from "react-native";
import { Stack } from "expo-router";
import Svg, { Circle, Line, Path, Text } from "react-native-svg";
import { shortDate, ymd } from "@spor-defteri/core/dates";
import { t } from "@spor-defteri/core/i18n";
import { useAppStore } from "../src/store/AppStoreContext";
import { chartGeometry } from "../src/store/progressStats";
import { bodyKeys, measurementPatch, saveMeasurement, type BodyKey, type Measurements } from "../src/store/profileActions";
import { Choices, Sheet, styles } from "../src/components/progress/Common";
import { fmt } from "../src/components/progress/logic";
import { unit } from "../src/components/profile/BodySummary";
import { AppText, Button, IconButton, Input, ListRow } from "../src/components/ui";
import { showAlert } from "../src/components/showAlert";
import { fonts, space } from "../src/theme";

const label = (key: BodyKey) => t("library.m_" + key);
const basic = bodyKeys.slice(0, 7);

function MeasurementForm({ initial, keys, close }: { initial: string; keys: readonly BodyKey[]; close: () => void }) {
  const { state, updateState } = useAppStore();
  const [date, setDate] = useState(initial);
  const [fields, setFields] = useState<Measurements>({});
  const previous = useMemo(() => state.body.find(b => b.date === date), [state.body, date]);
  function save() {
    const patch = measurementPatch(date, fields);
    if (!patch) return showAlert(t("profile.invalid"));
    updateState(s => saveMeasurement(s, patch));
    close();
  }
  return <Sheet title={t("html.prog_body")} close={close}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md }}>
      <Input label={t("html.date")} value={date} maxLength={10} placeholder={t("profile.date_format")}
        onChangeText={setDate} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.md }}>
        {keys.map(key => <View key={key} style={{ flexBasis: "46%", flexGrow: 1 }}>
          <Input label={t(key === "reach" || key === "balance" ? "html." + key + "_label" : "html.body_" + key)}
            keyboardType={key === "reach" ? "default" : "decimal-pad"}
            value={fields[key] ?? String(previous?.[key] ?? "")} selectTextOnFocus
            onChangeText={v => setFields(old => ({ ...old, [key]: v }))} />
        </View>)}
      </View>
      <Button label={t("html.btn_save")} onPress={save} />
    </ScrollView>
  </Sheet>;
}

function Chart({ points, metric }: { points: { date: string; v: number }[]; metric: BodyKey }) {
  const { palette } = useAppStore();
  const plot = useMemo(() => {
    const g = chartGeometry(points, null, 342, 200);
    return g && { ...g, path: g.points.map(({ x, y }, i) => (i ? "L" : "M") + x + " " + y).join(" ") };
  }, [points]);
  if (!plot) return <AppText variant="muted">{t(points.length ? "stats.chart_need" : "stats.no_records")}</AppText>;
  const text = { fill: palette.textMuted, fontFamily: fonts.semi, fontSize: 11 };
  return <View style={{ width: "100%", aspectRatio: 1.8 }} accessible
    accessibilityLabel={label(metric) + " · " + points[0].v + " → " + points[points.length - 1].v + " " + unit(metric)}>
    <Svg width="100%" height="100%" viewBox="-18 0 360 200">
      {plot.ticks.map(({ y, v }) => <React.Fragment key={y}>
        <Line x1={plot.left} x2={plot.right} y1={y} y2={y} stroke={palette.line2} />
        <Text {...text} x={plot.left - 5} y={y + 4} textAnchor="end">{fmt(v)}</Text>
      </React.Fragment>)}
      <Path d={plot.path} stroke={palette.primary} strokeWidth={2.5} strokeLinejoin="round" fill="none" />
      {(plot.points.length < 36 ? plot.points : plot.points.slice(-1)).map(({ x, y }, i) =>
        <Circle key={i} cx={x} cy={y} r={3} fill={palette.primary} />)}
      <Text {...text} x={plot.left} y={195}>{shortDate(points[0].date)}</Text>
      <Text {...text} x={plot.right} y={195} textAnchor="end">{shortDate(points[points.length - 1].date)}</Text>
    </Svg>
  </View>;
}

export default function MeasurementsScreen() {
  const { state, updateState } = useAppStore();
  const [editing, edit] = useState("");
  const [chosen, select] = useState<BodyKey>("weight");
  const keys = state.prefs.focus === "lift" ? basic : bodyKeys;
  const metric = keys.includes(chosen) ? chosen : "weight";
  const rows = useMemo(() => [...state.body].sort((a,b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0), [state.body]);
  const points = useMemo(() => rows.filter(row => row[metric] != null && Number.isFinite(Number(row[metric])))
    .map(row => ({ date: row.date, v: Number(row[metric]) })).reverse(), [rows, metric]);

  function remove(date: string) {
    showAlert(t("library.body_del_confirm", { date }), undefined, [
      { text: t("app.cancel"), style: "cancel" },
      { text: t("library.delete"), style: "destructive", onPress: () => updateState(s => {
        s.body = s.body.filter(row => row.date !== date);
      }) },
    ]);
  }
  return <>
    <Stack.Screen options={{ title: t("html.profile_measurements") }} />
    <FlatList data={rows} keyExtractor={row => row.date}
      contentContainerStyle={{ padding: space.lg, paddingBottom: 92 }}
      ListHeaderComponent={<View style={{ gap: space.md, marginBottom: space.lg }}>
        <Button label={t("profile.add")} icon="add" onPress={() => edit(ymd(new Date()))} />
        <Choices items={keys} label={label} value={metric} choose={select} />
        <Chart points={points} metric={metric} />
      </View>}
      renderItem={({ item }) => <View style={styles.row}>
        <ListRow style={{ flex: 1 }} title={item.date} onPress={() => edit(item.date)}
          subtitle={bodyKeys.filter(k => item[k] != null).map(k => label(k) + " " + item[k] + " " + unit(k)).join(" · ")} />
        <IconButton icon="trash-outline" accessibilityLabel={t("library.delete") + " " + item.date}
          onPress={() => remove(item.date)} />
      </View>} />
    {!!editing && <MeasurementForm keys={keys} initial={editing} close={() => edit("")} />}
  </>;
}
