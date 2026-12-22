import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { t, type Lang } from "@spor-defteri/core/i18n";
import { space, type Palette } from "../../theme";
import { AppText, Button, Card, Chip } from "../ui";

export interface ProgramChipItem {
  id: string;
  label: string;
}

export interface StartPanelProps {
  hasLive: boolean;
  programs: ProgramChipItem[];
  palette: Palette;
  lang: Lang;
  onReturnLive: () => void;
  onStartFree: () => void;
  onStartProgram: (progId: string) => void;
}

export const StartPanel = React.memo(function StartPanel({
  hasLive,
  programs,
  palette: _palette,
  lang: _lang,
  onReturnLive,
  onStartFree,
  onStartProgram,
}: StartPanelProps) {
  return (
    <Card style={styles.card}>
      <AppText variant="semi" accessibilityRole="header">
        {t("mobile.live_workout")}
      </AppText>

      {hasLive ? (
        <Button
          variant="primary"
          icon="play-circle"
          label={t("mobile.resume_workout")}
          onPress={onReturnLive}
        />
      ) : (
        <>
          <Button
            variant="primary"
            icon="play"
            label={t("mobile.start_free")}
            onPress={onStartFree}
          />

          {programs.length > 0 && (
            <View style={styles.progSection}>
              <AppText variant="eyebrow">{t("mobile.start_from_program")}</AppText>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.progChips}
              >
                {programs.map(p => (
                  <Chip
                    key={p.id}
                    label={p.label}
                    icon="list-outline"
                    onPress={() => onStartProgram(p.id)}
                  />
                ))}
              </ScrollView>
            </View>
          )}
        </>
      )}
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {
    marginBottom: 0,
    gap: space.md,
  },
  progSection: {
    gap: space.sm,
  },
  progChips: {
    gap: space.sm,
  },
});
