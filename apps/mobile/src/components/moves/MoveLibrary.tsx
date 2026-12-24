import React, { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { router, type Href } from "expo-router";
import { bodyModel } from "@spor-defteri/core/body-model";
import { t } from "@spor-defteri/core/i18n";
import { groupLabel } from "@spor-defteri/core/library";
import { useAppStore } from "../../store/AppStoreContext";
import type { ExerciseMeta } from "../../store/exerciseMuscles";
import { ALL_GROUP } from "../../store/exerciseSearch";
import { matchingMoves, moveIndex } from "../../store/moveLibrary";
import { space, TOUCH } from "../../theme";
import { BodyMap } from "../body";
import { Choices } from "../progress/Common";
import { AppText, Button, Input, ListRow } from "../ui";

function openMuscles(muscles: string[]) {
  router.push({ pathname: "/muscle", params: { m: muscles[0], alts: muscles.join(",") } } as unknown as Href);
}

export function MoveLibrary({ meta }: { meta: ExerciseMeta }) {
  const { state, palette, lang } = useAppStore();
  const [query, search] = useState("");
  const [group, select] = useState(ALL_GROUP);
  const index = useMemo(() => moveIndex(meta, lang), [meta, lang]);
  const active = index.groups.includes(group) ? group : ALL_GROUP;
  const { rows, equipmentHidden } = useMemo(() => matchingMoves(index, query, active), [index, query, active]);
  return <FlatList data={rows} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
    contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}
    keyExtractor={item => item.name}
    ListHeaderComponent={<View style={{ gap: space.sm, paddingBottom: space.sm }}>
      <BodyMap sex={bodyModel(state.prefs, state.profile.sex)} tiers={{}} palette={palette}
        lang={lang} onMuscles={openMuscles} />
      <Input value={query} onChangeText={search} autoCorrect={false} style={{ minHeight: TOUCH }}
        placeholder={t("html.lib_search_ph")} accessibilityLabel={t("html.lib_search_ph")} />
      <Choices items={index.groups} value={active} choose={select}
        label={id => id === ALL_GROUP ? t("ui.all_lbl") : groupLabel(id)} />
    </View>}
    renderItem={({ item }) => <ListRow title={item.name} subtitle={groupLabel(item.group)}
      accessibilityLabel={[item.name, groupLabel(item.group)].join(", ")}
      onPress={() => router.push({ pathname: "/exercise", params: { name: item.name } } as unknown as Href)} />}
    ListEmptyComponent={<View style={{ gap: space.md }}>
      <AppText variant="muted" accessibilityLiveRegion="polite">
        {t(equipmentHidden ? "moves.filtered" : "library.no_results")}
      </AppText>
      {equipmentHidden && <Button label={t("equipment.change")} onPress={() => router.push("/equipment" as Href)} />}
      <Button label={t("library.clear_filters")} onPress={() => { search(""); select(ALL_GROUP); }} />
    </View>} />;
}
