import React, { useMemo, useRef, useState } from "react";
import { FlatList, Linking, View } from "react-native";
import { router, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { bodyModel } from "@spor-defteri/core/body-model";
import { requirementOf } from "@spor-defteri/core/equipment";
import { t } from "@spor-defteri/core/i18n";
import { defaultExerciseSets, muscleLabel } from "@spor-defteri/core/musclemap";
import { useAppStore } from "../../store/AppStoreContext";
import type { ExerciseMeta } from "../../store/exerciseMuscles";
import { moveLoad } from "../../store/moveLibrary";
import { createTapGuard } from "../../store/tapGuard";
import { space } from "../../theme";
import { bodyColors, BodyMap } from "../body";
import { maxRatio } from "../body/geometry";
import { styles } from "../progress/Common";
import { showAlert } from "../showAlert";
import { AppText, Button, IconButton } from "../ui";

type Move = { name: string };
/** Haritanın altındaki "Ön/Arka" yazısı ve üst boşluğu. */
const CAPTION = 26;

export function MovePages({ rows, meta, empty }: { rows: Move[]; meta: ExerciseMeta; empty: string }) {
  const { bottom } = useSafeAreaInsets();
  const [height, measure] = useState(0);
  // Virtualized cards may unmount. Retain the preview locally, never in workout data.
  const previews = useRef(new Map<string, number>()).current;
  return <View style={{ flex: 1, marginBottom: bottom }} onLayout={e => measure(e.nativeEvent.layout.height)}>
    {!rows.length ? <View style={{ padding: space.lg, gap: space.md }}>
      <AppText variant="muted">{t(empty)}</AppText>
      {empty === "moves.filtered" && <Button label={t("equipment.change")} onPress={() => router.push("/equipment" as Href)} />}
    </View>
      // pagingEnabled kısa fiskeyi geri çeviriyordu; bu ayarla her fiske tam bir kart ilerler.
      : height > 0 && <FlatList data={rows} snapToInterval={height} disableIntervalMomentum decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        initialNumToRender={1} maxToRenderPerBatch={2} windowSize={3}
        keyExtractor={item => item.name}
        getItemLayout={(_, index) => ({ index, length: height, offset: index * height })}
        renderItem={({ item, index }) => <MoveCard {...{ item, meta, height, previews }}
          position={index + 1} total={rows.length} />} />}
  </View>;
}

function MoveCard({ item, meta, height, position, total, previews }: {
  item: Move; meta: ExerciseMeta; height: number; position: number; total: number; previews: Map<string, number>;
}) {
  const { state, lang, palette, addExerciseToLive } = useAppStore();
  const { name } = item;
  const [sets, change] = useState(() => previews.get(name) ?? defaultExerciseSets(name, meta.musclesOf));
  const [room, measure] = useState(0);
  const [allow] = useState(() => createTapGuard());
  const { tiers, legend } = useMemo(() => moveLoad(name, sets, meta), [name, sets, meta, lang]);
  const colors = useMemo(() => bodyColors(palette), [palette]);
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
      <View style={styles.row}>
        <AppText variant="title" numberOfLines={2} maxFontSizeMultiplier={1.2} style={{ flex: 1 }}>{name}</AppText>
        {total > 1 && <AppText variant="semi" style={{ color: palette.primary }}>{position} / {total}</AppText>}
      </View>
      <AppText variant="muted" numberOfLines={2} maxFontSizeMultiplier={1.2}>{equipment}</AppText>
      {/* Kart kendi içinde kaymaz: harita, yazılardan kalan yere sığacak kadar küçülür. */}
      <View style={{ flex: 1, minHeight: 0, overflow: "hidden", justifyContent: "center", alignItems: "center" }}
        onLayout={e => measure(e.nativeEvent.layout.height)}>
        {room > CAPTION && <View style={{ width: "100%", maxWidth: (room - CAPTION) * maxRatio * 2 + space.xs }}>
          <BodyMap sex={bodyModel(state.prefs, state.profile.sex)} {...{ tiers, palette, lang }} />
        </View>}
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
        <AppText variant="small" numberOfLines={2} maxFontSizeMultiplier={1.2} style={{ flex: 1 }}>{label} · {muscles.map(muscleLabel).join(", ")}</AppText>
      </View>)}
    <View style={styles.row}>
      <Button label={t("bodymap.how_to")} size="sm" style={{ flex: 1 }} accessibilityLabel={t("bodymap.how_online")}
        onPress={() => Linking.openURL("https://www.youtube.com/results?search_query=" + encodeURIComponent(name + " exercise form"))
          .catch(() => showAlert(t("moves.link_error")))} />
      <Button label={action} size="sm" variant="primary" style={{ flex: 1.25 }}
        accessibilityLabel={action + ", " + name} onPress={useMove} />
    </View>
  </View>;
}
