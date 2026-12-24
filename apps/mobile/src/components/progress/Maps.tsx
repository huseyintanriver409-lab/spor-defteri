import React, { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { router, type Href } from "expo-router";
import { rankText } from "../../store/moveLibrary";
import { useFocusedNow } from "./useFocusedNow";
import { bodyModel } from "@spor-defteri/core/body-model";
import { shortDate, ymd } from "@spor-defteri/core/dates";
import { t, tCount } from "@spor-defteri/core/i18n";
import { muscleLabel } from "@spor-defteri/core/musclemap";
import { programName } from "@spor-defteri/core/programs";
import { useAppStore } from "../../store/AppStoreContext";
import type { ExerciseMeta } from "../../store/exerciseMuscles";
import { muscleDetail, recovery, recoveryMap, weekLoad, weeklyTiers, weekSummary } from "../../store/progressStats";
import { BodyLegend, BodyMap, ModelToggle, paintedTiers, type Tiers } from "../body";
import { AppText, Button, IconButton, ListRow, SectionTitle } from "../ui";
import { Choices, Sheet, Stats, styles } from "./Common";
import { durText, fmt, selectedWeek } from "./logic";

type Props = { meta: ExerciseMeta; now: number; readyMap?: ReturnType<typeof recoveryMap> };

export function Maps({ meta, week }: { meta: ExerciseMeta; week: boolean }) {
  const now = useFocusedNow();
  return week ? <Week meta={meta} now={now} /> : <Fatigue meta={meta} now={now} />;
}

function Fatigue({ meta, now }: Props) {
  const { state, lang, updateState } = useAppStore();
  const data = useMemo(() => recovery(state, meta, now), [state, meta, now, lang]);
  return <>
    <View style={styles.row}>
      <AppText variant="title" style={{ flex: 1 }}>{data.summary.label}</AppText>
      <ModelToggle sex={bodyModel(state.prefs, state.profile.sex)} onChange={sex => updateState(s => { s.prefs.body = sex; })} />
    </View>
    <MapView meta={meta} now={now} tiers={data.tiers} kind="fatigue"
      readyMap={data.map} sorenessMuscles={data.sorenessMuscles} />
  </>;
}

function Week({ meta, now }: Props) {
  const { state } = useAppStore();
  const [offset, change] = useState(0);
  const { start, end } = useMemo(() => selectedWeek(now, offset), [now, offset]);
  const summary = useMemo(() => weekSummary(state, meta, start), [state, meta, start]);
  const tiers = useMemo(() => meta.liftOn() ? weeklyTiers(weekLoad(state, meta, start)) : {},
    [state, meta, start]);
  const { days, sets, volume, timeMs, yoga } = summary;
  const values: [string, string][] = [[tCount("html.stat_days", days), fmt(days)]];
  if (meta.liftOn()) values.push([tCount("html.stat_sets", sets), fmt(sets)], [t("html.stat_volume"), fmt(volume)]);
  values.push([t("html.stat_time"), timeMs ? durText(timeMs) : "–"]);
  return <>
    <View style={styles.row}>
      <IconButton icon="chevron-back" accessibilityLabel={t("html.prev_week_title")} onPress={() => change(n => n - 1)} />
      <AppText variant="semi" style={{ flex: 1, textAlign: "center" }}>
        {shortDate(ymd(start))} – {shortDate(end)} {end.slice(0, 4)}
      </AppText>
      <IconButton icon="chevron-forward" disabled={!offset} accessibilityLabel={t("html.next_week_title")}
        onPress={() => change(n => Math.min(n + 1, 0))} />
    </View>
    {offset < 0 && <Button variant="quiet" label={t("html.week_today")} onPress={() => change(0)} />}
    {days || sets || timeMs || yoga?.hasEntries ? <>
      <Stats values={values} />
      {Object.keys(tiers).length > 0 && <MapView meta={meta} now={now} tiers={tiers} kind="session" />}
      {yoga && <>
        <SectionTitle label={t("html.yoga_title")} />
        <Stats values={[[tCount("html.stat_days", yoga.goal.days), fmt(yoga.goal.days)],
          [t("html.y_min"), fmt(yoga.minutes)], [t("html.y_poses"), fmt(yoga.poses)]]} />
      </>}
    </> : <Button label={t("stats.add_workout")} icon="add" onPress={() =>
      router.push({ pathname: "/log", params: { date: offset ? ymd(start) : ymd(new Date(now)) } } as unknown as Href)} />}
  </>;
}

function MapView({ tiers, meta, now, kind, readyMap, sorenessMuscles }: Props & {
  tiers: Tiers; kind: "session" | "fatigue"; sorenessMuscles?: readonly string[];
}) {
  const { state, palette, lang } = useAppStore();
  const sex = bodyModel(state.prefs, state.profile.sex);
  const [muscles, show] = useState<string[]>([]);
  const painted = useMemo(() => paintedTiers(sex, tiers), [sex, tiers]);
  return <>
    <BodyMap {...{ tiers, sex, palette, lang, sorenessMuscles }} onMuscles={show} />
    <BodyLegend kind={kind} paintedTiers={painted} palette={palette} />
    {!!muscles.length && <MuscleSheet {...{ muscles, meta, now, readyMap }} close={() => show([])} />}
  </>;
}

function MuscleSheet({ muscles, meta, now, close, readyMap }: Props & { muscles: string[]; close: () => void }) {
  const { state, lang } = useAppStore();
  const [muscle, choose] = useState(muscles[0]);
  const map = useMemo(() => readyMap ?? recoveryMap(state, meta, now), [readyMap, state, meta, now]);
  const { r, tier, list, programs } = useMemo(() => muscleDetail(state, muscle, meta, now, map),
    [state, muscle, meta, now, map, lang]);
  const hours = r ? Math.ceil(r.need - r.hrs) : 0;
  const remaining = hours < 24 ? t("bodymap.hours", { n: fmt(hours) })
    : t("bodymap.days_hours", { d: fmt(Math.floor(hours / 24)), h: fmt(hours % 24) });
  const rows = useMemo(() => [
    ...programs.map(({ p, sets }) => ({ title: programName(p), value: t("bodymap.sets_n", { n: fmt(sets) }) })),
    ...list.slice(0, 4).map(row => ({ title: row.name, value: rankText(row) })),
  ], [programs, list, lang]);
  return <Sheet title={muscleLabel(muscle)} close={close}>
    {muscles.length > 1 && <Choices items={muscles} label={muscleLabel} value={muscle}
      choose={choose} />}
    <AppText variant="semi">{r ? t("muscles.fatigue_" + tier) : t("bodymap.not_trained")}
      {hours > 0 ? " · " + remaining : ""}</AppText>
    <FlatList key={muscle} data={rows} keyExtractor={(_, i) => String(i)}
      renderItem={({ item, index }) => <>
        {index === 0 && programs.length > 0 && <SectionTitle label={t("bodymap.in_programs")} />}
        {index === programs.length && <SectionTitle label={t("bodymap.moves")} />}
        <ListRow title={item.title} subtitle={item.value} />
      </>}
      ListFooterComponent={<Button label={t("moves.all")} onPress={() => {
        close();
        router.push({ pathname: "/muscle", params: { m: muscle, alts: muscles.join(",") } } as unknown as Href);
      }} />} />
  </Sheet>;
}
