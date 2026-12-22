import React from "react";
import { StyleSheet, View } from "react-native";
import { t } from "@spor-defteri/core/i18n";
import type { WarmupStep, WorkBackup } from "../../store/warmupFlow";
import { space } from "../../theme";
import { AppText, Button, Chip, SectionTitle } from "../ui";

interface WarmupProps {
  plan: WarmupStep[];
  done: number;
  backup: WorkBackup | null;
  onSelect: (index: number) => void;
  onSkip: () => void;
}

export function WarmupGuide({ plan, done, backup, onSelect, onSkip }: WarmupProps) {
  if (!plan.length) return null;
  const label = ({ w, r }: WarmupStep) => `${w} ${t("log.u_kg")} × ${r}`;

  return (
    <View>
      <SectionTitle label={t("mobile.warmup_guide")}
        right={<AppText variant="eyebrow">{done}/{plan.length}</AppText>} />
      <View style={styles.steps}>
        {plan.map((step, index) => index < done ? (
          <Chip key={index} label={label(step)} icon="checkmark-circle" selected={false}
            onPress={() => onSelect(index)} />
        ) : (
          <Chip key={index} label={label(step)} selected={index === done}
            tone="accent" onPress={() => onSelect(index)} />
        ))}
      </View>
      {backup && (
        <Button size="sm" icon="arrow-forward" style={styles.skip} onPress={onSkip}
          label={`${t("live.skip_warmup")} (${label(backup)})`} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  skip: { marginTop: space.sm },
});
