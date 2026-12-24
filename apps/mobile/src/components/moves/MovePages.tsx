import React, { useMemo, useRef, useState } from "react";
import { FlatList, Linking, ScrollView, View } from "react-native";
import { router, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { bodyModel } from "@spor-defteri/core/body-model";
import { requirementOf } from "@spor-defteri/core/equipment";
import { t } from "@spor-defteri/core/i18n";
import { defaultExerciseSets, EVIDENCE, muscleLabel, type Ranked } from "@spor-defteri/core/musclemap";
import { useAppStore } from "../../store/AppStoreContext";
import type { ExerciseMeta } from "../../store/exerciseMuscles";
import { levelKeys, moveLoad, rankText } from "../../store/moveLibrary";
import { createTapGuard } from "../../store/tapGuard";
import { space } from "../../theme";
import { bodyColors, BodyMap } from "../body";
import { maxRatio } from "../body/geometry";
import { Sheet, styles } from "../progress/Common";
import { showAlert } from "../showAlert";
import { AppText, Button, IconButton } from "../ui";

type Move = Ranked | { name: string };
type Context = { meta: ExerciseMeta; muscle: string };

export function MovePages({ rows, muscle, meta, empty }: Context & { rows: Move[]; empty: string }) {
  const { bottom } = useSafeAreaInsets();
  const [height, measure] = useState(0);
  // Virtualized cards may unmount. Retain the preview locally, never in workout data.
  const previews = useRef(new Map<string, number>()).current;
  return <View style={{ flex: 1, marginBottom: bottom }} onLayout={e => measure(e.nativeEvent.layout.height)}>
    {!rows.length ? <View style={{ padding: space.lg, gap: space.md }}>
      <AppText variant="muted">{t(empty)}</AppText>
      {empty === "moves.filtered" && <Button label={t("equipment.change")} onPress={() => router.push("/equipment" as Href)} />}
    </View>
      : height > 0 && <FlatList data={rows} pagingEnabled nestedScrollEnabled
        initialNumToRender={1} maxToRenderPerBatch={2} windowSize={3}
        keyExtractor={item => item.name}
        getItemLayout={(_, index) => ({ index, length: height, offset: index * height })}
        renderItem={({ item, index }) => <MoveCard {...{ item, muscle, meta, height, previews }}
          position={index + 1} total={rows.length} />} />}
  </View>;
}

function MoveCard({ item, muscle, meta, height, position, total, previews }: Context & {
  item: Move; height: number; position: number; total: number; previews: Map<string, number>;
}) {
  const { state, lang, palette, addExerciseToLive } = useAppStore();
  const { name } = item;
  const [sets, change] = useState(() => previews.get(name) ?? defaultExerciseSets(name, meta.musclesOf));
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  const [help, showHelp] = useState(false);
  const [allow] = useState(() => createTapGuard());
  const { tiers, legend } = useMemo(() => moveLoad(name, sets, meta), [name, sets, meta, lang]);
  const colors = useMemo(() => bodyColors(palette), [palette]);
  const note = "group" in item && item.group != null ? EVIDENCE[muscle]?.[item.group]?.note : "";
  const equipment = useMemo(() => {
    const custom = state.custom.find(e => e.name === name && Array.isArray(e.need));
    const req = requirementOf(name, custom ? [{ name, need: custom.need }] : []);
    if (!req) return t("moves.unknown");
    if (!req.need.length) return t("presets.equip_none");
    return [req.need, ...(req.alt ?? [])].map(ids => ids.map(id => t("equipment." + id)).join(" + ")).join(" / ");
  }, [name, state.custom, lang]);

  function step(delta: number) {
    const next = Math.max(1, Math.min(15, sets + delta));
    previews.set(name, next);
    change(next);
  }

  function useMove() {
    if (!allow()) return;
    if (state.live && addExerciseToLive(name, 3) !== null) router.push("/live");
    else router.push({ pathname: "/log", params: { ex: name } } as unknown as Href);
  }

  const action = t(state.live ? "bodymap.add_to_workout" : "log.manual_entry");
  return <View style={{ height, paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm }}>
    <ScrollView nestedScrollEnabled alwaysBounceVertical={false} scrollEnabled={content > viewport + 1}
      onLayout={e => setViewport(e.nativeEvent.layout.height)} onContentSizeChange={(_, h) => setContent(h)}
      contentContainerStyle={{ flexGrow: 1, gap: space.xs }}>
      <View style={styles.row}>
        <AppText variant="title" style={{ flex: 1 }}>{name}</AppText>
        {total > 1 && <AppText variant="semi" style={{ color: palette.primary }}>{position} / {total}</AppText>}
      </View>
      <AppText variant="muted">{equipment}</AppText>
      {"kind" in item && <View style={styles.row}>
        <AppText variant="semi" style={{ flex: 1 }}>{rankText(item)}</AppText>
        <IconButton icon="information-circle-outline" accessibilityLabel={t("bodymap.evidence_levels")}
          onPress={() => showHelp(true)} />
      </View>}
      {!!note && <AppText variant="small" style={{ color: palette.textMuted }}>{note}</AppText>}
      <View style={{ flexGrow: 1, justifyContent: "center", alignItems: "center" }}>
        <View style={{ width: "100%", maxWidth: Math.max(160, (height - 365) * maxRatio * 2) }}>
          <BodyMap sex={bodyModel(state.prefs, state.profile.sex)} {...{ tiers, palette, lang }} />
        </View>
      </View>
      <View style={[styles.row, { justifyContent: "center", backgroundColor: palette.card }]}>
        <IconButton icon="remove" disabled={sets <= 1} accessibilityLabel={t("bodymap.set_less")} onPress={() => step(-1)} />
        <AppText variant="title" accessibilityLiveRegion="polite" style={{ minWidth: 94, textAlign: "center" }}>
          {t("bodymap.sets_n", { n: sets })}
        </AppText>
        <IconButton icon="add" disabled={sets >= 15} accessibilityLabel={t("bodymap.set_more")} onPress={() => step(1)} />
      </View>
      {!legend.length && <AppText variant="muted">{t("muscles.unassigned")}</AppText>}
      {legend.map(({ color, label, muscles }) => <View key={color} style={styles.row}>
        <View style={{ width: 12, height: 12, backgroundColor: colors[color] }} />
        <AppText variant="small" style={{ flex: 1 }}>{label} · {muscles.map(muscleLabel).join(", ")}</AppText>
      </View>)}
    </ScrollView>
    <View style={styles.row}>
      <Button label={t("bodymap.how_to")} size="sm" style={{ flex: 1 }} accessibilityLabel={t("bodymap.how_online")}
        onPress={() => Linking.openURL("https://www.youtube.com/results?search_query=" + encodeURIComponent(name + " exercise form"))
          .catch(() => showAlert(t("moves.link_error")))} />
      <Button label={action} size="sm" variant="primary" style={{ flex: 1.25 }}
        accessibilityLabel={action + ", " + name} onPress={useMove} />
    </View>
    {help && <Sheet title={t("bodymap.evidence_levels")} close={() => showHelp(false)}>
      <ScrollView contentContainerStyle={{ gap: space.sm }}>
        {Object.values(levelKeys).map(key => <View key={key}>
          <AppText variant="semi">{t(key)}</AppText>
          <AppText variant="small">{t(key + "_d")}</AppText>
        </View>)}
      </ScrollView>
    </Sheet>}
  </View>;
}
