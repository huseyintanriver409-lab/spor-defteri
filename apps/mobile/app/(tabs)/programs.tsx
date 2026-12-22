import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { showAlert } from "../../src/components/showAlert";
import { router, useFocusEffect } from "expo-router";
import { t } from "@spor-defteri/core/i18n";
import { programName, type NamedProgram } from "@spor-defteri/core/programs";
import { programItems } from "@spor-defteri/core/program-data";
import { AppText, Button, Card, IconButton } from "../../src/components/ui";
import { Movements } from "../../src/components/programs/Movements";
import { useAppStore } from "../../src/store/AppStoreContext";
import { isProgramInPlan, todaysProgramId, visiblePrograms, type DeletedProgram } from "../../src/store/programActions";
import { createTapGuard } from "../../src/store/tapGuard";
import { space } from "../../src/theme";

export default function Programs() {
  const { state, ready, lang, palette, startLiveSession, copyProgram, deleteProgram, restoreProgram } = useAppStore();
  const [undo, setUndo] = useState<{ deleted: DeletedProgram; name: string } | null>(null);
  const [allowStart] = useState(() => createTapGuard());
  const [allowEdit] = useState(() => createTapGuard());
  const [allowCopy] = useState(() => createTapGuard());
  const programs = useMemo(() => visiblePrograms(state).map(p => ({
    id: String(p.id), name: programName(p as NamedProgram), items: programItems({ items: p.items }),
  })), [state, lang]);
  const [today, setToday] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    setToday(todaysProgramId(state));
  }, [state]));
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
          if (deleted) setUndo({ deleted, name });
        } },
      ]);
  }

  if (!ready) return null;
  return (
    <View style={{ flex: 1, paddingBottom: state.live ? 80 : 0 }}>
      <FlatList
        contentContainerStyle={{ padding: space.lg, flexGrow: 1 }}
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
              <IconButton icon="pencil-outline" accessibilityLabel={t("programs.edit")}
                onPress={() => { if (!allowEdit()) return; router.push({ pathname: "/program-edit", params: { id } }); }} />
              <IconButton icon="copy-outline" accessibilityLabel={t("programs.copy")}
                onPress={() => { if (!allowCopy()) return; copyProgram(id); }} />
              <IconButton icon="trash-outline" accessibilityLabel={t("app.delete")} onPress={() => remove(id, name)} />
            </View>
          </Card>
        )}
      />
      {undo && (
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
