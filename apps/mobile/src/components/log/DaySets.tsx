import React from "react";
import { StyleSheet, View } from "react-native";
import { t, tCount, type Lang } from "@spor-defteri/core/i18n";
import type { WorkSet } from "@spor-defteri/core/training";
import { space, TOUCH, type Palette } from "../../theme";
import { AppText, Card, IconButton } from "../ui";

export interface DayEntryItem {
  id: string;
  ex: string;
  sets: WorkSet[];
}

export interface DaySetsProps {
  entries: DayEntryItem[];
  isToday: boolean;
  palette: Palette;
  lang: Lang;
  onDeleteSet: (entryId: string, setIndex: number, exName: string) => void;
}

function formatSetValue(s: WorkSet): string {
  const kg = t("log.u_kg");
  if (s.sec != null && Number(s.sec) > 0) {
    const w = s.w ? `${s.w} ${kg} · ` : "";
    return `${w}${s.sec} ${t("log.u_sec")}`;
  }
  return `${s.w ?? 0} ${kg} × ${s.r ?? 0}`;
}

function typeBadgeLabel(type?: string): string | null {
  if (type === "w") return t("live.warmup");
  if (type === "d") return t("live.type_drop");
  if (type === "f") return t("live.type_failure");
  return null;
}

export const DaySets = React.memo(function DaySets({
  entries,
  isToday,
  palette,
  lang: _lang,
  onDeleteSet,
}: DaySetsProps) {
  const totalSets = entries.reduce((n, e) => n + e.sets.length, 0);

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <AppText variant="semi" accessibilityRole="header">
          {isToday ? t("mobile.today_sets") : t("mobile.day_sets")}
        </AppText>
        <AppText variant="eyebrow">
          {totalSets} {tCount("home.set_label", totalSets)}
        </AppText>
      </View>

      {entries.length > 0 && (
        <View>
          {entries.map((entry, groupIdx) => (
            <View
              key={entry.id}
              style={[
                styles.group,
                groupIdx > 0 && [
                  styles.groupDivider,
                  { borderTopColor: palette.border },
                ],
              ]}
            >
              <AppText variant="semi" numberOfLines={1}>
                {entry.ex}
              </AppText>
              {entry.sets.map((s, idx) => {
                const badge = typeBadgeLabel(s.t);
                return (
                  <View
                    key={`${entry.id}-${idx}`}
                    style={[styles.setRow, { borderTopColor: palette.border }]}
                  >
                    <AppText variant="eyebrow" style={styles.setIdx}>
                      #{idx + 1}
                    </AppText>
                    <View style={styles.setValues}>
                      <AppText variant="semi">{formatSetValue(s)}</AppText>
                      {s.rir != null && s.rir !== "" && (
                        <AppText variant="eyebrow">
                          {t("live.rir")} {s.rir}
                        </AppText>
                      )}
                      {badge && (
                        <AppText
                          variant="small"
                          style={{ color: palette.textMuted }}
                        >
                          {badge}
                        </AppText>
                      )}
                    </View>
                    <IconButton
                      icon="trash-outline"
                      iconSize={18}
                      color={palette.danger}
                      accessibilityLabel={`${t("log.delete_set")} #${idx + 1}`}
                      onPress={() => onDeleteSet(entry.id, idx, entry.ex)}
                    />
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      )}
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {
    marginBottom: 0,
    gap: space.md,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm,
  },
  group: {
    gap: space.xs,
  },
  groupDivider: {
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: 1,
  },
  setRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: TOUCH,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  setIdx: {
    minWidth: 26,
  },
  setValues: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: space.sm,
  },
});
