import React, { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { shortDate } from "@spor-defteri/core/dates";
import { t } from "@spor-defteri/core/i18n";
import { platesFor } from "@spor-defteri/core/training";
import type { LiveSuggestion } from "../../store/liveSuggest";
import { space, TOUCH } from "../../theme";
import { AppText, Button, IconButton, Input } from "../ui";

const format = (value: number | string, lang: string) =>
  lang === "tr" ? String(value).replace(".", ",") : String(value);

export const HistoryHint = React.memo(function HistoryHint({ data, cardio, lang }: {
  data: LiveSuggestion; cardio: boolean; lang: string;
}) {
  if (!data.date || !data.sets.length) return null;
  const sets = data.sets.map(s => {
    const w = format(s.w ?? 0, lang);
    const r = format(s.r ?? 0, lang);
    if (s.sec) return (Number(s.w) ? w + " " + t("live.u_kg") + " · " : "") + s.sec + " " + t("live.u_sec");
    if (cardio) return w + " " + t("live.u_min") + " · " + r + " " + t("live.u_km");
    return Number(s.w) ? w + " " + t("live.u_kg") + " × " + r : r + " " + t("live.u_reps");
  });
  const inc = format(data.increment, lang);
  const hint = data.reason === "top" ? t("live.hit_plus_kg", { inc })
    : data.reason === "easy" ? t("live.rir3_plus_kg", { inc })
    : data.reason === "hard" ? t("live.same_weight")
    : data.reason === "time" ? t("live.hit_plus_sec") : "";
  return (
    <View style={styles.block}>
      <AppText variant="small">
        {t(data.fromBase ? "live.base_label" : "live.last_label")} · {shortDate(data.date)} · {sets.join(", ")}
      </AppText>
      {!!hint && <AppText variant="semi">{hint}</AppText>}
    </View>
  );
});

export function PlatesHint({ weight, bar, available, lang }: {
  weight: number; bar: number; available: number[]; lang: string;
}) {
  const label = useMemo(() => {
    // Serbest metin alanındaki aşırı büyük sayılar platesFor döngüsüne girmesin.
    if (!bar || !weight || weight > 10000) return "";
    if (weight < bar) return t("live.bar_heavier", { bar: format(bar, lang) });
    const { used, rest } = platesFor((weight - bar) / 2, available);
    const counts = new Map<number, number>();
    for (const plate of used) counts.set(plate, (counts.get(plate) ?? 0) + 1);
    const list = Array.from(counts, ([p, n]) => (n > 1 ? n + "×" : "") + format(p, lang));
    const load = list.length ? list.join(" + ") + " " + t("live.u_kg") : t("live.empty_bar");
    const missing = rest > 0.01 ? " · " + t("live.missing_kg", { kg: format(Math.round(rest * 200) / 100, lang) }) : "";
    return t("tools.h_each_side") + " · " + load + missing;
  }, [weight, bar, available, lang]);
  return label ? <AppText style={styles.block} variant="small" accessibilityLabel={label}
    numberOfLines={1} adjustsFontSizeToFit>{label}</AppText> : null;
}

export function ExerciseNote({ note, onSave }: { note: string; onSave: (text: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  // Başka harekete geçince ya da ekran küçülünce yazılan not kaybolmasın.
  const latest = useRef({ draft, note, onSave });
  useEffect(() => { latest.current = { draft, note, onSave }; });
  useEffect(() => () => {
    const { draft: text, note: old, onSave: save } = latest.current;
    if (text !== null && text.trim() !== old) save(text.trim());
  }, []);
  if (draft === null) return (
    <View style={styles.row}>
      {note ? <AppText style={styles.flex} variant="small">{note}</AppText> : null}
      <Button size="sm" variant="quiet" icon="create-outline"
        label={t(note ? "log.edit" : "live.add_note")}
        accessibilityLabel={t(note ? "log.edit" : "live.add_note") + " · " + t("live.ex_note")}
        onPress={() => setDraft(note)} />
    </View>
  );
  return (
    <View style={styles.block}>
      <Input label={t("live.ex_note")} multiline autoFocus value={draft} onChangeText={setDraft}
        placeholder={t("live.note_ph")} style={{ minHeight: TOUCH }} />
      <View style={styles.row}>
        <Button style={styles.flex} size="sm" label={t("live.save")} onPress={() => {
          onSave(draft.trim());
          setDraft(null);
        }} />
        <IconButton icon="close" accessibilityLabel={t("app.cancel")} onPress={() => setDraft(null)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: space.sm, gap: space.xs },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  flex: { flex: 1 },
});
