import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { MONTHS_LONG, niceDate, pad, parse, ymd } from "@spor-defteri/core/dates";
import { t } from "@spor-defteri/core/i18n";
import { space } from "../../theme";
import { Sheet, styles } from "../progress/Common";
import { AppText, Button, IconButton, ListRow, Stepper } from "../ui";

type EditorProps = { title: string; close: () => void; save: (value: string) => void };

export function NumberEditor({ title, close, save, value, kind }: EditorProps & {
  value: string; kind: "time" | "dur" | "remind";
}) {
  const [first, setFirst] = useState(value.split(":")[0]);
  const [minute, setMinute] = useState(value.split(":")[1] ?? "00");
  const clock = kind === "time";
  const valid = !clock || (first !== "" && minute !== "" && +first < 24 && +minute < 60);

  function field(label: string, text: string, set: (s: string) => void, min: number, max?: number) {
    return <Stepper label={label} value={text} keyboardType="number-pad"
      onChangeText={s => set(s.replace(/\D/g, "").slice(0, clock ? 2 : 9))}
      onStep={direction => {
        const n = Number(text) + direction;
        set(max === undefined ? String(Math.max(min, n)) : pad(n < 0 ? max : n > max ? 0 : n));
      }} />;
  }

  return <Sheet title={title} close={close}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.sm }}>
      {clock ? <>
        {field(t("mobile.plan_hour"), first, setFirst, 0, 23)}
        {field(t("mobile.plan_minute"), minute, setMinute, 0, 59)}
      </> : field(t("mobile.u_min_short"), first, setFirst, kind === "dur" ? 10 : 0)}
      <Button variant="primary" label={t("html.btn_save")} disabled={!valid}
        onPress={() => save(clock ? pad(first) + ":" + pad(minute) : first)} />
    </ScrollView>
  </Sheet>;
}

export function DateEditor({ title, close, save, today, date, origin, blocked }: EditorProps & {
  today: string; date: string; origin?: string; blocked?: Set<string>;
}) {
  const [month, setMonth] = useState(() => parse((date > today ? date : today).slice(0, 7) + "-01"));
  const year = month.getFullYear(), m = month.getMonth();
  const days = Array.from({ length: new Date(year, m + 1, 0).getDate() },
    (_, i) => ymd(new Date(year, m, i + 1))).filter(d => d >= today);
  return <Sheet title={title} close={close}>
    <View style={styles.row}>
      <IconButton icon="chevron-back" accessibilityLabel={t("html.prev_month_title")}
        disabled={ymd(month) <= today} onPress={() => setMonth(new Date(year, m - 1, 1))} />
      <AppText variant="semi" style={{ flex: 1, textAlign: "center" }}>{MONTHS_LONG[m]} {year}</AppText>
      <IconButton icon="chevron-forward" accessibilityLabel={t("html.next_month_title")}
        onPress={() => setMonth(new Date(year, m + 1, 1))} />
    </View>
    {!origin && !!date && <Button label={t("html.until_none")} onPress={() => save("")} />}
    {!!origin && origin !== date && origin >= today &&
      <Button label={t("mobile.plan_restore") + " · " + niceDate(origin)} disabled={blocked?.has(origin)}
        onPress={() => save(origin)} />}
    <ScrollView key={ymd(month)}>
      {days.map(d => <ListRow key={d} title={niceDate(d)}
        right={d === date ? <AppText>✓</AppText>
          : blocked?.has(d) ? <AppText variant="muted">{t("mobile.plan_done")}</AppText> : undefined}
        onPress={d === date || blocked?.has(d) ? undefined : () => save(d)} />)}
    </ScrollView>
  </Sheet>;
}
