import React, { useMemo } from "react";
import { Stack, useLocalSearchParams } from "expo-router";
import { t } from "@spor-defteri/core/i18n";
import { MUSCLES, muscleLabel, rankForMuscle, sessionBreakdown } from "@spor-defteri/core/musclemap";
import { MovePages } from "../src/components/moves/MovePages";
import { useAppStore } from "../src/store/AppStoreContext";
import { createExerciseMeta } from "../src/store/exerciseMuscles";

export default function Exercise() {
  const { name } = useLocalSearchParams<{ name?: string }>();
  const { state, ready, lang } = useAppStore();
  const meta = useMemo(() => createExerciseMeta(state), [state]);
  const { muscle, rows, empty } = useMemo(() => {
    const known = meta.allEx().find(e => e.name === name);
    if (!known || !meta.discoverableEx().includes(known)) {
      return { muscle: "", rows: [], empty: !known ? "library.no_results"
        : meta.groupShown(known.group) ? "moves.filtered" : "library.no_results" };
    }
    const muscle = sessionBreakdown([{ ex: known.name, sets: 1 }], meta.musclesOf)
      .find(row => MUSCLES.includes(row.muscle))?.muscle ?? "";
    const rows = muscle ? rankForMuscle(muscle, [known.name], meta.musclesOf) : [{ name: known.name }];
    return { muscle, rows, empty: "library.no_results" };
  }, [meta, name, lang]);
  return <>
    <Stack.Screen options={{ title: muscle ? muscleLabel(muscle) : t("bodymap.moves") }} />
    {ready && <MovePages key={name} {...{ rows, muscle, meta, empty }} />}
  </>;
}
