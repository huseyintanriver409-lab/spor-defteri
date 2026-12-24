import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { t, type Lang } from "@spor-defteri/core/i18n";
import { space, TOUCH, type Palette } from "../../theme";
import { AppText, Button, Chip, SectionTitle, Stepper } from "../ui";
import { DateNav } from "./DateNav";

export type LogSetType = "" | "w" | "d" | "f";

const SET_TYPES: readonly [LogSetType, string][] = [
  ["", "live.type_normal"],
  ["w", "live.warmup"],
  ["d", "live.type_drop"],
  ["f", "live.type_failure"],
];

const RIR_VALUES: readonly (number | null)[] = [null, 0, 1, 2, 3, 4, 5];

export interface ManualSetFormProps {
  selectedDate: string;
  today: string;
  selectedEx: string;
  isTimed: boolean;
  isCardio: boolean;
  hasLastSet: boolean;
  weightStr: string;
  repsStr: string;
  secStr: string;
  rir: number | null;
  setType: LogSetType;
  palette: Palette;
  lang: Lang;
  onPrevDate: () => void;
  onNextDate: () => void;
  onToday: () => void;
  onOpenPicker: () => void;
  onFillLast: () => void;
  onWeightChange: (val: string) => void;
  onRepsChange: (val: string) => void;
  onSecChange: (val: string) => void;
  onAdjustWeight: (delta: number) => void;
  onAdjustAmount: (delta: number) => void;
  onRirChange: (val: number | null) => void;
  onSetTypeChange: (val: LogSetType) => void;
  onSaveSet: () => void;
}

export const ManualSetForm = React.memo(function ManualSetForm({
  selectedDate,
  today,
  selectedEx,
  isTimed,
  isCardio,
  hasLastSet,
  weightStr,
  repsStr,
  secStr,
  rir,
  setType,
  palette,
  lang,
  onPrevDate,
  onNextDate,
  onToday,
  onOpenPicker,
  onFillLast,
  onWeightChange,
  onRepsChange,
  onSecChange,
  onAdjustWeight,
  onAdjustAmount,
  onRirChange,
  onSetTypeChange,
  onSaveSet,
}: ManualSetFormProps) {
  const weightLabel = t(isCardio ? "log.l_time_min" : "log.l_weight_kg");
  const amountLabel = t(isTimed ? "mobile.l_time_sn" : isCardio ? "log.l_distance_km" : "log.l_reps");
  const exercise = selectedEx || t("log.pick_ex");
  const exLabel = t("programs.ex_aria");

  return (
    <View style={styles.section}>
      <SectionTitle
        label={t("mobile.manual_set_title")}
        style={styles.topSectionTitle}
        right={
          hasLastSet ? (
            <Button
              size="sm"
              variant="quiet"
              icon="refresh"
              label={t("mobile.fill_last")}
              onPress={onFillLast}
            />
          ) : undefined
        }
      />

      <DateNav
        selectedDate={selectedDate}
        today={today}
        palette={palette}
        lang={lang}
        onPrev={onPrevDate}
        onNext={onNextDate}
        onToday={onToday}
      />

      <Pressable
        onPress={onOpenPicker}
        accessibilityRole="button"
        accessibilityLabel={`${exLabel}: ${exercise}`}
        style={({ pressed }) => [
          styles.exRow,
          { borderBottomColor: palette.border },
          pressed && { backgroundColor: palette.cardAlt },
        ]}
      >
        <View style={styles.exMain}>
          <AppText variant="eyebrow">{exLabel}</AppText>
          <AppText variant="semi" numberOfLines={1}>
            {exercise}
          </AppText>
        </View>
        <Ionicons name="chevron-down" size={20} color={palette.textMuted} />
      </Pressable>

      <View style={styles.inputs}>
        <Stepper
          style={styles.field}
          label={weightLabel}
          value={weightStr}
          onChangeText={onWeightChange}
          onStep={dir => onAdjustWeight(dir * (isCardio ? 1 : 2.5))}
          decrementLabel={t("live.dec", { label: weightLabel })}
          incrementLabel={t("live.inc", { label: weightLabel })}
        />
        <Stepper
          style={styles.field}
          label={amountLabel}
          keyboardType={isCardio ? "decimal-pad" : "number-pad"}
          value={isTimed ? secStr : repsStr}
          onChangeText={isTimed ? onSecChange : onRepsChange}
          onStep={dir => onAdjustAmount(dir * (isTimed ? 5 : isCardio ? 0.5 : 1))}
          decrementLabel={t("live.dec", { label: amountLabel })}
          incrementLabel={t("live.inc", { label: amountLabel })}
        />
      </View>

      {!isCardio && <><View style={styles.chipBlock}>
        <AppText variant="eyebrow">{t("live.rir")}</AppText>
        <View style={styles.rirRow}>
          {RIR_VALUES.map(v => (
            <Chip
              key={v === null ? "none" : String(v)}
              label={v === null ? "—" : String(v)}
              tone="accent"
              selected={rir === v}
              onPress={() => onRirChange(v)}
              style={styles.rirChip}
            />
          ))}
        </View>
      </View>

      <View style={styles.chipBlock}>
        <AppText variant="eyebrow">{t("mobile.set_type")}</AppText>
        <View style={styles.chipRow}>
          {SET_TYPES.map(([val, key]) => (
            <Chip
              key={key}
              label={t(key)}
              tone="accent"
              selected={setType === val}
              onPress={() => onSetTypeChange(val)}
            />
          ))}
        </View>
      </View></>}

      <Button
        variant="secondary"
        icon="checkmark-circle-outline"
        label={t("mobile.save_set")}
        disabled={!selectedEx}
        onPress={onSaveSet}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  section: {
    gap: space.md,
  },
  topSectionTitle: {
    marginTop: space.xs,
    marginBottom: 0,
  },
  exRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: TOUCH,
    paddingVertical: space.sm,
    borderBottomWidth: 1,
    gap: space.sm,
  },
  exMain: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  inputs: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.sm,
  },
  field: {
    flexGrow: 1,
    flexBasis: 190,
  },
  chipBlock: {
    gap: space.xs,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.xs,
  },
  rirRow: {
    flexDirection: "row",
    gap: 2,
  },
  rirChip: {
    flex: 1,
    minHeight: TOUCH,
    minWidth: 0,
    paddingHorizontal: 0,
  },
});
