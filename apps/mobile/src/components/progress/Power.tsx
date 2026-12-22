import React, { useCallback, useMemo, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { setGender } from "@spor-defteri/core/body-model";
import { t } from "@spor-defteri/core/i18n";
import { useAppStore } from "../../store/AppStoreContext";
import { power } from "../../store/progressStats";
import { AppText, SectionTitle, Stepper } from "../ui";
import { Choices, Empty, styles } from "./Common";
import { fmt } from "./logic";

const genders: Record<string, string> = { m: "html.gender_male", f: "html.gender_female", o: "html.gender_other" };

function WeightInput() {
  const { state, updateState } = useAppStore();
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const commit = useCallback(() => {
    if (pending.current === null) return;
    const value = pending.current.replace(",", ".").replace(/\.$/, "");
    pending.current = null;
    setDraft(null);
    updateState(s => { s.profile.bw = value; });
  }, [updateState]);

  useFocusEffect(useCallback(() => {
    const listener = AppState.addEventListener("change", status => {
      if (status !== "active") commit();
    });
    return () => { listener.remove(); commit(); };
  }, [commit]));

  return <Stepper label={t("html.body_weight")} value={draft ?? state.profile.bw}
    onChangeText={text => {
      if (!/^\d*(?:[.,]\d*)?$/.test(text) || !Number.isFinite(Number(text.replace(",", ".")))) return;
      pending.current = text;
      setDraft(text);
    }}
    onCommit={commit}
    onStep={dir => {
      const base = parseFloat((pending.current ?? state.profile.bw).replace(",", ".")) || 70;
      pending.current = String(Math.max(0, Math.round((base + dir * 0.5) * 10) / 10));
      commit();
    }} />;
}

export function Power() {
  const { state, updateState, palette } = useAppStore();
  const { bw, score, level, lifts } = useMemo(() => power(state), [state]);
  const automatic = useMemo(() => state.body.some(b => !!b.weight), [state]);
  if (!state.entries.length) return <Empty />;
  return <>
    <SectionTitle label={t("html.sex_label")} />
    <Choices items={Object.keys(genders)} label={id => t(genders[id])} value={state.profile.sex}
      choose={id => updateState(s => setGender(s, id))} />
    {automatic ? <View style={styles.row}>
      <AppText variant="muted" style={{ flex: 1 }}>{t("html.bodyweight_label")}</AppText>
      <AppText variant="title">{t("stats.kg_val", { n: fmt(bw) })}</AppText>
    </View> : <WeightInput />}
    {!bw ? null : score === null ? <AppText variant="muted">{t("stats.log_1_10")}</AppText> : <>
      <SectionTitle label={t("stats.power_score")} />
      <View style={styles.row}>
        <AppText variant="display">{fmt(score)}</AppText>
        <AppText variant="semi">{t("stats.lv_" + level)}</AppText>
      </View>
      {lifts.map(({ L, best, s, lv }) => <View key={L.key} style={{ gap: 6 }}>
        <View style={styles.row}>
          <AppText variant="semi" style={{ flex: 1 }}>{L.label}</AppText>
          <AppText variant="eyebrow">{best ? t("stats.kg_val", { n: fmt(best) }) : "–"}</AppText>
          {lv !== undefined && <AppText variant="small">{t("stats.lv_" + lv)}</AppText>}
        </View>
        <View style={{ height: 6, backgroundColor: palette.line2 }}>
          <View style={{ height: 6, width: `${s ?? 0}%`, backgroundColor: palette.primary }} />
        </View>
      </View>)}
    </>}
  </>;
}
