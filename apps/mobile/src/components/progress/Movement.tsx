import React, { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, { Circle, Line, Path, Text } from "react-native-svg";
import { shortDate } from "@spor-defteri/core/dates";
import { t } from "@spor-defteri/core/i18n";
import { useAppStore, usePalette } from "../../store/AppStoreContext";
import type { ExerciseMeta } from "../../store/exerciseMuscles";
import { chartGeometry, history, recordedNames, type Metric } from "../../store/progressStats";
import { fonts } from "../../theme";
import { AppText, ListRow, SectionTitle } from "../ui";
import { Choices, Empty, Sheet, Stats } from "./Common";
import { fmt, fmtSec, measures } from "./logic";

const labels = { w: "live.u_kg", e: "html.metric_e1rm", v: "html.metric_volume",
  max: "html.metric_longest", sum: "html.metric_total" };
const titles = { w: "stats.t_heaviest", e: "stats.t_e1rm", v: "stats.t_volume",
  max: "stats.t_longest_sec", sum: "stats.t_total_sec" };

export function Movement({ meta, exercise, select }: {
  meta: ExerciseMeta; exercise: string; select: (name: string) => void;
}) {
  const { state, lang, palette } = useAppStore();
  const [visible, show] = useState(false);
  const [requested, request] = useState<Metric>("w");
  const names = useMemo(() => recordedNames(state, meta), [state, meta, lang]);
  const ex = names.includes(exercise) ? exercise : names[0] ?? "";
  const { metric, options } = useMemo(() => measures(meta, ex, requested), [meta, ex, requested]);
  const data = useMemo(() => history(state, ex, metric, meta, names), [state, ex, metric, meta, names]);
  if (!state.entries.length) return <Empty />;
  if (!ex) return <AppText variant="muted">{t("stats.no_records")}</AppText>;
  const { cardio, yoga, timed, max, oneRM, count, forecast } = data;
  const value = timed ? fmtSec : fmt;
  const values: [string, string][] = [];
  if (!yoga && max !== null) values.push([t(timed ? "stats.rec_time" : "stats.rec_kg"), value(max)]);
  if (oneRM !== null) values.push([t(timed ? "stats.total_time_lbl" : "stats.e1rm_lbl"), value(oneRM)]);
  values.push([t("html.stat_sessions"), fmt(count)]);
  return <>
    <ListRow title={ex} divider={false} onPress={() => show(true)} right={<Ionicons name="chevron-down" size={20} color={palette.textMuted} />} />
    {visible && <Sheet title={t("html.move")} close={() => show(false)}>
      <FlatList data={names} keyExtractor={name => name} renderItem={({ item }) =>
        <ListRow title={item} onPress={() => { select(item); show(false); }} />} />
    </Sheet>}
    {!!options.length && <Choices items={options} label={id => t(labels[id])} value={metric} choose={request} />}
    <SectionTitle label={t(cardio ? "stats.t_session_min" : titles[metric])} />
    <Chart data={data} />
    <Stats values={values} />
    {forecast && <AppText variant="semi" numberOfLines={1} adjustsFontSizeToFit>
      {forecast.plateau ? t("stats.plateau", { n: fmt(forecast.n) })
        : t("stats.forecast_html", { a: fmt(forecast.slope * 7), b: fmt(forecast.pred) }).replace(/<\/?b>/g, "")}
    </AppText>}
  </>;
}

function Chart({ data: { points, proj } }: { data: ReturnType<typeof history> }) {
  const palette = usePalette();
  const plot = useMemo(() => {
    const g = chartGeometry(points, proj, 342, 200);
    if (!g) return null;
    return { ...g, path: g.points.map(({ x, y }, i) => (i ? "L" : "M") + x + " " + y).join(" ") };
  }, [points, proj]);
  if (!plot) return <AppText variant="muted">{t(points.length ? "stats.chart_need" : "stats.no_records")}</AppText>;
  const last = plot.points[plot.points.length - 1];
  const text = { fill: palette.textMuted, fontFamily: fonts.semi, fontSize: 11 };
  return <View style={{ width: "100%", aspectRatio: 1.8 }} accessible accessibilityLabel={t("stats.chart_aria")}>
    <Svg width="100%" height="100%" viewBox="-18 0 360 200">
      {plot.ticks.map(({ y, v }) => <React.Fragment key={y}>
        <Line x1={plot.left} x2={plot.right} y1={y} y2={y} stroke={palette.line2} />
        <Text {...text} x={plot.left - 5} y={y + 4} textAnchor="end">{fmt(v)}</Text>
      </React.Fragment>)}
      <Path d={plot.path} stroke={palette.primary} strokeWidth={2.5} strokeLinejoin="round" fill="none" />
      {(plot.points.length < 36 ? plot.points : [last]).map(({ x, y }, i) =>
        <Circle key={i} cx={x} cy={y} r={3} fill={palette.primary} />)}
      {plot.proj && <>
        <Line x1={last.x} y1={last.y} x2={plot.proj.x} y2={plot.proj.y}
          strokeDasharray="5 5" stroke={palette.primary} strokeWidth={2} />
        <Circle cx={plot.proj.x} cy={plot.proj.y} r={4} fill={palette.bg} stroke={palette.primary} strokeWidth={2} />
      </>}
      <Text {...text} x={plot.left} y={195}>{shortDate(points[0].date)}</Text>
      <Text {...text} x={plot.right} y={195} textAnchor="end">
        {proj ? t("stats.forecast_lbl", { date: shortDate(proj.date) }) : shortDate(points[points.length - 1].date)}
      </Text>
    </Svg>
  </View>;
}
