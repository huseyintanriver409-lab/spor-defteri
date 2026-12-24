import React from "react";
import { StyleSheet, View } from "react-native";
import { t, tCount } from "@spor-defteri/core/i18n";
import { targetSets } from "@spor-defteri/core/session-load";
import type { LiveItem } from "../../store/f1Actions";
import { space, TOUCH } from "../../theme";
import { AppText, Chip, SectionTitle, Stepper } from "../ui";
import { parseNum } from "./values";

const types = [
  ["", "live.type_normal"],
  ["w", "live.warmup"],
  ["d", "live.type_drop"],
  ["f", "live.type_failure"],
] as const;
export type SetType = (typeof types)[number][0];

interface SetEntryProps {
  item: LiveItem;
  done: number;
  weightStep: number;
  weight: string;
  onWeight: (value: string) => void;
  timed: boolean;
  cardio: boolean;
  amount: string;
  onAmount: (value: string) => void;
  rir: number | null;
  onRir: (value: number | null) => void;
  setType: SetType;
  onType: (type: SetType) => void;
  history: React.ReactNode;
  children: React.ReactNode;
}

export function SetEntry({
  item, done, weightStep, weight, onWeight, timed, cardio, amount, onAmount,
  rir, onRir, setType, onType, history, children,
}: SetEntryProps) {
  const target = targetSets(item);
  const step = timed ? 5 : cardio ? 0.5 : 1;
  const weightLabel = t(cardio ? "log.l_time_min" : "log.l_weight_kg");
  const amountLabel = t(timed ? "mobile.l_time_sn" : cardio ? "log.l_distance_km" : "log.l_reps");
  const changeWeight = (direction: -1 | 1) => {
    const next = Math.round((parseNum(weight) + direction * (cardio ? 1 : weightStep)) * 100) / 100;
    onWeight(String(Math.max(0, next)));
  };
  const changeAmount = (direction: -1 | 1) => {
    const next = Math.round((parseNum(amount) + direction * step) * 10) / 10;
    onAmount(String(Math.max(cardio ? 0 : step, next)));
  };

  return (
    <View>
      <AppText variant="title" accessibilityRole="header">{item.ex}</AppText>
      <AppText variant="muted">
        {t("mobile.target")}: {done}/{target} {tCount("home.set_label", target)}
        {item.reps ? ` · ${item.reps} ${t(timed ? "live.u_sec" : "log.u_reps")}` : ""}
      </AppText>
      {history}
      <View style={styles.inputs}>
        <Stepper style={styles.field} label={weightLabel}
          value={weight} onChangeText={onWeight} onStep={changeWeight}
          decrementLabel={t("live.dec", { label: weightLabel })}
          incrementLabel={t("live.inc", { label: weightLabel })} />
        <Stepper style={styles.field} label={amountLabel}
          keyboardType={cardio ? "decimal-pad" : "number-pad"} value={amount} onChangeText={onAmount} onStep={changeAmount}
          decrementLabel={t("live.dec", { label: amountLabel })}
          incrementLabel={t("live.inc", { label: amountLabel })} />
      </View>
      {children}
      {!cardio && <><SectionTitle label={t("live.rir")} />
      <View style={styles.rirRow}>
        {[null, 0, 1, 2, 3, 4, 5].map(value => (
          <Chip key={value ?? "none"} label={value == null ? "—" : String(value)}
            tone="accent" selected={rir === value} onPress={() => onRir(value)}
            style={styles.rirChip} />
        ))}
      </View>
      <SectionTitle label={t("mobile.set_type")} />
      <View style={styles.row}>
        {types.map(([value, key]) => (
          <Chip key={key} label={t(key)} tone="accent" selected={setType === value}
            onPress={() => onType(value)} />
        ))}
      </View></>}
    </View>
  );
}

const styles = StyleSheet.create({
  inputs: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.lg },
  field: { flexGrow: 1, flexBasis: 190 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  rirRow: { flexDirection: "row", gap: 2 },
  rirChip: { flex: 1, minHeight: TOUCH, minWidth: 0, paddingHorizontal: 0 },
});
