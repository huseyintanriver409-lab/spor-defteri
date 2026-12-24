import React, { useMemo, useState } from "react";
import { Stack, useLocalSearchParams } from "expo-router";
import { t } from "@spor-defteri/core/i18n";
import { muscleLabel } from "@spor-defteri/core/musclemap";
import { MovePages } from "../src/components/moves/MovePages";
import { Choices } from "../src/components/progress/Common";
import { useAppStore } from "../src/store/AppStoreContext";
import { createExerciseMeta } from "../src/store/exerciseMuscles";
import { muscleParams, rankedMoves } from "../src/store/moveLibrary";

export default function Muscle() {
  const { m, alts } = useLocalSearchParams<{ m?: string; alts?: string }>();
  const muscles = useMemo(() => muscleParams(m, alts), [m, alts]);
  return <MuscleReel key={muscles.join(",")} muscles={muscles} />;
}

function MuscleReel({ muscles }: { muscles: string[] }) {
  const { state, ready, lang } = useAppStore();
  const [muscle, choose] = useState(muscles[0] ?? "");
  const meta = useMemo(() => createExerciseMeta(state), [state]);
  const rows = useMemo(() => rankedMoves(muscle, state, meta), [muscle, state, meta, lang]);
  const empty = useMemo(() => {
    if (!muscle || rows.length) return "library.no_results";
    if (!meta.liftOn()) return "moves.focus";
    if (state.prefs.equip?.length) {
      const all = createExerciseMeta({ ...state, prefs: { ...state.prefs, equip: [] } });
      if (rankedMoves(muscle, state, all).length) return "moves.filtered";
    }
    return "library.no_results";
  }, [muscle, rows, meta, state]);
  return <>
    <Stack.Screen options={{ title: muscle ? muscleLabel(muscle) : t("bodymap.moves") }} />
    {muscles.length > 1 && <Choices items={muscles} value={muscle} label={muscleLabel} choose={choose} />}
    {ready && <MovePages key={muscle} {...{ rows, meta, muscle, empty }} />}
  </>;
}
