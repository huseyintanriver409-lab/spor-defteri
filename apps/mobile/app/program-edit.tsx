import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, View } from "react-native";
import { showAlert } from "../src/components/showAlert";
import { router, Stack, useLocalSearchParams, usePreventRemove } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t } from "@spor-defteri/core/i18n";
import { programName, type NamedProgram } from "@spor-defteri/core/programs";
import { programItems } from "@spor-defteri/core/program-data";
import { AppText, Button, Chip, IconButton, Input } from "../src/components/ui";
import { ExercisePickerModal } from "../src/components/ExercisePickerModal";
import { useAppStore } from "../src/store/AppStoreContext";
import { moveProgramItem, removeProgramItem, ssLabels } from "../src/store/programActions";
import { createTapGuard } from "../src/store/tapGuard";
import { space, TOUCH } from "../src/theme";

type Row = { key: number; ex: string; sets: string; reps: string; ss?: boolean };

function sameRows(a: readonly Row[], b: readonly Row[]): boolean {
  return a.length === b.length && a.every((row, i) => row.key === b[i].key && Boolean(row.ss) === Boolean(b[i].ss));
}

function exit() {
  if (router.canGoBack()) router.back();
  else router.replace({ pathname: "/programs", params: { section: "programs" } });
}

export default function ProgramEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { ready, state } = useAppStore();
  const program = id ? state.programs.find(p => p.id === id) : undefined;
  const missing = ready && !!id && !program;
  useEffect(() => {
    if (missing) exit();
  }, [missing]);

  if (!ready || missing) return null;
  return <Editor key={id} id={id} program={program as StoredProgram | undefined} />;
}

type StoredProgram = NamedProgram & { items?: unknown[] };

function Editor({ id, program }: { id?: string; program?: StoredProgram }) {
  const { palette, saveProgram } = useAppStore();
  const insets = useSafeAreaInsets();
  const [initial] = useState(() => ({
    name: program ? programName(program) : "",
    rows: programItems(program ?? {}).map((item, key): Row => ({
      key, ex: item.ex, sets: String(item.sets), reps: String(item.reps), ss: key > 0 && !!item.ss,
    })),
  }));
  const [name, setName] = useState(initial.name);
  const [rows, setRows] = useState(initial.rows);
  const nextKey = useRef(rows.length);
  const [picker, setPicker] = useState<number | "new" | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [allowSave] = useState(() => createTapGuard());
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const dirty = name !== initial.name || rows.length !== initial.rows.length || rows.some((row, i) => {
    const prev = initial.rows[i];
    return row.ex !== prev.ex || row.sets !== prev.sets || row.reps !== prev.reps || Boolean(row.ss) !== Boolean(prev.ss);
  });
  const disablePrevention = usePreventRemove(!leaving && (dirty || picker !== null), ({ repeat }) => {
    if (picker !== null) {
      setPicker(null);
      return;
    }
    showAlert(t("mobile.unsaved_title"), undefined, [
      { text: t("mobile.stay"), style: "cancel" },
      { text: t("mobile.leave"), style: "destructive", onPress: () => {
        setLeaving(true);
        repeat();
      } },
    ]);
  });

  function save() {
    if (leaving || !allowSave()) return;
    const result = saveProgram({ id, name, items: rows });
    if (!result.ok && result.error !== "not_found") {
      showAlert(result.error === "name_req" ? t("programs.name_req") : t("programs.ex_req"));
      return;
    }
    setLeaving(true);
    disablePrevention();
    exit();
  }

  function update(key: number, values: Partial<Row>) {
    setRows(old => old.map(row => row.key === key ? { ...row, ...values } : row));
  }

  function select(ex: string) {
    if (picker === "new") {
      const row = { key: nextKey.current++, ex, sets: "3", reps: "10", ss: false };
      setRows(old => [...old, row]);
      requestAnimationFrame(() => scroll.current?.scrollToEnd());
    } else if (picker !== null) update(picker, { ex });
    setPicker(null);
  }

  const labels = ssLabels(rows);
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: id ? t("programs.edit_program") : t("programs.new_program") }} />
      <ScrollView ref={scroll} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: insets.bottom + space.xl }}>
        <Input label={t("mobile.name")} value={name} onChangeText={setName} />
        {rows.map((row, i) => (
          <View key={row.key} style={{ borderTopWidth: 1, borderColor: palette.border, gap: space.sm, paddingTop: space.sm }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Pressable accessibilityRole="button" onPress={() => { Keyboard.dismiss(); setPicker(row.key); }}
                style={{ flex: 1, minHeight: TOUCH, justifyContent: "center" }}>
                <AppText variant="semi">{[labels[i], row.ex || t("programs.ex_placeholder")].filter(Boolean).join(" · ")}</AppText>
              </Pressable>
              <IconButton icon="chevron-up" accessibilityLabel={t("mobile.move_up")}
                disabled={sameRows(moveProgramItem(rows, i, -1), rows)}
                onPress={() => setRows(old => moveProgramItem(old, i, -1))} />
              <IconButton icon="chevron-down" accessibilityLabel={t("mobile.move_down")}
                disabled={sameRows(moveProgramItem(rows, i, 1), rows)}
                onPress={() => setRows(old => moveProgramItem(old, i, 1))} />
              <IconButton icon="close" accessibilityLabel={t("programs.remove_ex")}
                onPress={() => setRows(old => removeProgramItem(old, i))} />
            </View>
            <View style={{ flexDirection: "row", gap: space.sm, alignItems: "flex-end", flexWrap: "wrap" }}>
              <View style={{ width: 72 }}>
                <Input label={t("html.set_label")} keyboardType="number-pad" value={row.sets}
                  onChangeText={sets => update(row.key, { sets })} />
              </View>
              <View style={{ flexGrow: 1, flexBasis: 86 }}>
                <Input label={t("log.l_reps")} value={row.reps}
                  onChangeText={reps => update(row.key, { reps })} />
              </View>
              {i > 0 && <Chip label={t("mobile.superset")} accessibilityLabel={t("programs.ss_title")}
                tone="accent" selected={Boolean(row.ss)} onPress={() => update(row.key, { ss: !row.ss })} />}
            </View>
          </View>
        ))}
        <Button label={t("programs.ex_req")} icon="add" variant="secondary"
          onPress={() => { Keyboard.dismiss(); setPicker("new"); }} />
        <Button label={t("live.save")} variant="primary" disabled={leaving} onPress={save} />
      </ScrollView>
      <ExercisePickerModal visible={picker !== null} onClose={() => setPicker(null)}
        selected={rows.find(r => r.key === picker)?.ex} onSelect={select} />
    </View>
  );
}
