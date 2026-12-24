import React from "react";
import { StyleSheet, View } from "react-native";
import { niceDate } from "@spor-defteri/core/dates";
import { t, type Lang } from "@spor-defteri/core/i18n";
import { space, TOUCH, type Palette } from "../../theme";
import { AppText, Button, IconButton } from "../ui";

export interface DateNavProps {
  selectedDate: string;
  today: string;
  palette: Palette;
  lang: Lang;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}

export const DateNav = React.memo(function DateNav({
  selectedDate,
  today,
  palette,
  lang: _lang,
  onPrev,
  onNext,
  onToday,
}: DateNavProps) {
  const dateLabel = t("html.date");
  return (
    <View style={[styles.row, { borderBottomColor: palette.border }]}>
      <IconButton
        icon="chevron-back"
        color={palette.text}
        accessibilityLabel={t("live.dec", { label: dateLabel })}
        onPress={onPrev}
      />

      <View style={styles.center}>
        <AppText variant="semi" numberOfLines={1}>
          {niceDate(selectedDate)}
        </AppText>
        {selectedDate !== today && (
          <Button
            size="sm"
            variant="quiet"
            label={t("mobile.back_to_today")}
            onPress={onToday}
          />
        )}
      </View>

      <IconButton
        icon="chevron-forward"
        color={palette.text}
        accessibilityLabel={t("live.inc", { label: dateLabel })}
        disabled={selectedDate >= today}
        onPress={onNext}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: TOUCH,
    paddingVertical: space.xs,
    borderBottomWidth: 1,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space.xs,
  },
});
