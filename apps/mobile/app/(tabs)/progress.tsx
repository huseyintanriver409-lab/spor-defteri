import { BodySummary } from "../../src/components/profile/BodySummary";
import React, { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { t } from "@spor-defteri/core/i18n";
import { useAppStore } from "../../src/store/AppStoreContext";
import { createExerciseMeta } from "../../src/store/exerciseMuscles";
import { Choices } from "../../src/components/progress/Common";
import { Maps } from "../../src/components/progress/Maps";
import { Movement } from "../../src/components/progress/Movement";
import { Records } from "../../src/components/progress/Records";
import { Power } from "../../src/components/progress/Power";

const labels = { recovery: "home.recovery", week: "html.prog_week", movement: "html.prog_hist",
  records: "html.prog_rec", power: "html.prog_power", body: "html.prog_body" };
type Section = keyof typeof labels;
const all = Object.keys(labels) as Section[];
const yoga: Section[] = ["week", "movement", "body"];

export default function Progress() {
  const { state } = useAppStore();
  const meta = useMemo(() => createExerciseMeta(state), [state]);
  const sections = meta.liftOn() ? all : yoga;
  const [chosen, select] = useState<Section>(sections[0]);
  const [exercise, setExercise] = useState("");
  const section = sections.includes(chosen) ? chosen : sections[0];
  const bottom = state.live ? 92 : 28;
  return <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 10, gap: 12 }}>
    <Choices items={sections} value={section} label={id => t(labels[id])} choose={select} />
    {section === "records" ? <Records meta={meta} bottom={bottom} open={ex => {
      setExercise(ex);
      select("movement");
    }} /> : <ScrollView key={section} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 16, paddingBottom: bottom }}>
      {section === "movement" ? <Movement meta={meta} exercise={exercise} select={setExercise} />
        : section === "body" ? <BodySummary />
        : section === "power" ? <Power />
        : <Maps meta={meta} week={section === "week"} />}
    </ScrollView>}
  </View>;
}
