import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { showAlert } from "../../src/components/showAlert";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { MoveLibrary } from "../../src/components/moves/MoveLibrary";
import { t } from "@spor-defteri/core/i18n";
import { programName, type NamedProgram } from "@spor-defteri/core/programs";
import { programItems } from "@spor-defteri/core/program-data";
import { AppText, Button, Card, IconButton } from "../../src/components/ui";
import { Movements } from "../../src/components/programs/Movements";
import { WeeklyMap } from "../../src/components/programs/WeeklyMap";
import { WeeklyPlan } from "../../src/components/programs/WeeklyPlan";
import { Maps } from "../../src/components/progress/Maps";
import { Choices } from "../../src/components/progress/Common";
import { programsWithMap } from "../../src/components/programs/mapAvailability";
import { useFocusedNow } from "../../src/components/progress/useFocusedNow";
import { createExerciseMeta } from "../../src/store/exerciseMuscles";
import { programWeek } from "../../src/store/progressStats";
import { useAppStore } from "../../src/store/AppStoreContext";
import { isProgramInPlan, todaysProgramId, visiblePrograms, type DeletedProgram } from "../../src/store/programActions";
import { createTapGuard } from "../../src/store/tapGuard";
import { space } from "../../src/theme";

const labels = { moves: "bodymap.moves", programs: "html.seg_programs", recovery: "home.recovery",
  week: "html.prog_week", plan: "html.seg_plan" };
type Section = keyof typeof labels;
const all = Object.keys(labels) as Section[];

export default function Programs() {
  const { state, ready, lang, palette, startLiveSession, copyProgram, deleteProgram, restoreProgram } = useAppStore();
  const [undo, setUndo] = useState<{ deleted: DeletedProgram; name: string } | null>(null);
  const [allowStart] = useState(() => createTapGuard());
  const [allowEdit] = useState(() => createTapGuard());
  const [allowCopy] = useState(() => createTapGuard());
  const [openId, setOpenId] = useState<string | null>(null);
  const { section: requested } = useLocalSearchParams<{ section?: string }>();
  const meta = useMemo(() => createExerciseMeta(state), [state]);
  const sections = meta.liftOn() ? all : all.filter(id => id !== "recovery");
  const section = sections.find(id => id === requested) ?? "moves";
  const day = useFocusedNow("day");
  const mapIds = useMemo(() => programsWithMap(state, meta, new Date(day)), [state, meta, day]);
  const week = useMemo(() => openId && mapIds.has(openId) ? programWeek(state, openId, meta, new Date(day)) : null,
    [state, openId, meta, mapIds, day]);
  const programs = useMemo(() => visiblePrograms(state).map(p => ({
    id: String(p.id), name: programName(p as NamedProgram), items: programItems({ items: p.items }),
  })), [state, lang]);
  const today = useMemo(() => todaysProgramId(state, day), [state, day]);
  useFocusEffect(useCallback(() => () => setUndo(null), []));
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(timer);
  }, [undo]);

  function start(id?: string) {
    if (!allowStart()) return;
    if (id && !state.live) startLiveSession(id);
    router.push("/live");
  }

  function add() {
    showAlert(t("programs.add_program"), undefined, [
      { text: t("presets.ready_programs"), onPress: () => router.push("/program-library") },
      { text: t("programs.add_own"), onPress: () => router.push("/program-edit") },
      { text: t("app.cancel"), style: "cancel" },
    ]);
  }

  function remove(id: string, name: string) {
    showAlert(t("programs.del_confirm", { name }),
      isProgramInPlan(state, id) ? t("programs.del_plan_note") : undefined, [
        { text: t("app.cancel"), style: "cancel" },
        { text: t("app.delete"), style: "destructive", onPress: () => {
          const deleted = deleteProgram(id);
          if (deleted) {
            setOpenId(current => current === id ? null : current);
            setUndo({ deleted, name });
          }
        } },
      ]);
  }

  if (!ready) return null;
  return (
    <View style={{ flex: 1, paddingBottom: state.live ? 80 : 0 }}>
      <View style={{ paddingHorizontal: space.lg, paddingVertical: space.sm }}>
        <Choices items={sections} value={section}
          label={id => t(labels[id])}
          choose={id => { setUndo(null); router.setParams({ section: id }); }} />
      </View>
      {section === "moves" ? <MoveLibrary meta={meta} /> : section === "plan" ? <WeeklyPlan day={day} add={add} />
        : section === "recovery" || section === "week" ? <ScrollView key={section}
          contentContainerStyle={{ gap: space.lg, paddingHorizontal: space.lg, paddingBottom: space.xl }}>
          <Maps meta={meta} week={section === "week"} />
        </ScrollView> : <FlatList
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg, flexGrow: 1 }}
        data={programs}
        keyExtractor={item => item.id}
        ListHeaderComponent={
          <View style={{ gap: space.sm, marginBottom: space.md }}>
            {!!state.live && !!programs.length && (
              <Button variant="primary" label={t("mobile.resume_workout")} onPress={() => start()} />
            )}
            {programs.length ? (
              <Button icon="add" label={t("programs.add_program")} onPress={add} />
            ) : (
              <>
                <Button variant="primary" label={t("presets.ready_programs")}
                  onPress={() => router.push("/program-library")} />
                <Button icon="add" label={t("programs.add_own")} onPress={() => router.push("/program-edit")} />
              </>
            )}
          </View>
        }
        renderItem={({ item: { id, name, items } }) => (
          <Card style={{ gap: space.sm }}>
            <AppText variant="title">{name}</AppText>
            <Movements items={items} />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap" }}>
              {!state.live && (
                <Button label={t("programs.start")} variant={today === id ? "primary" : "quiet"}
                  onPress={() => start(id)} style={{ flexGrow: 1, marginRight: space.sm }} />
              )}
              {mapIds.has(id) && (
                <Pressable accessibilityRole="button" accessibilityLabel={t("muscles.weekly")}
                  accessibilityState={{ expanded: openId === id }}
                  onPress={() => setOpenId(current => current === id ? null : id)}
                  style={({ pressed }) => pressed && { backgroundColor: palette.cardAlt }}>
                  <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <IconButton icon="body-outline" accessibilityLabel={t("muscles.weekly")}
                      color={openId === id ? palette.primary : undefined} />
                  </View>
                </Pressable>
              )}
              <IconButton icon="pencil-outline" accessibilityLabel={t("programs.edit")}
                onPress={() => { if (!allowEdit()) return; router.push({ pathname: "/program-edit", params: { id } }); }} />
              <IconButton icon="copy-outline" accessibilityLabel={t("programs.copy")}
                onPress={() => { if (!allowCopy()) return; copyProgram(id); }} />
              <IconButton icon="trash-outline" accessibilityLabel={t("app.delete")} onPress={() => remove(id, name)} />
            </View>
            {openId === id && <WeeklyMap week={week} />}
          </Card>
        )}
      />}
      {section === "programs" && undo && (
        <View style={{ backgroundColor: palette.cardAlt, flexDirection: "row", alignItems: "center", padding: space.sm }}>
          <AppText accessibilityLiveRegion="polite" numberOfLines={2} style={{ flex: 1 }}>
            {t("programs.deleted", { name: undo.name })}
          </AppText>
          <Button variant="quiet" label={t("html.snack_undo")} onPress={() => {
            restoreProgram(undo.deleted);
            setUndo(null);
          }} />
        </View>
      )}
    </View>
  );
}
