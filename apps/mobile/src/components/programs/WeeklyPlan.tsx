import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { DAYS, niceDate, shortDate, ymd } from "@spor-defteri/core/dates";
import { t } from "@spor-defteri/core/i18n";
import { WEEK_CODES, type Plan } from "@spor-defteri/core/plan";
import { programName, type NamedProgram } from "@spor-defteri/core/programs";
import { useAppStore, usePalette } from "../../store/AppStoreContext";
import { nextPlan, trainedDays, upcomingPlan, type PlanAction } from "../../store/planActions";
import { space } from "../../theme";
import { Choices, Sheet, styles } from "../progress/Common";
import { AppText, Button, Card, Chip, IconButton, ListRow } from "../ui";
import { DateEditor, NumberEditor } from "./PlanEditors";

type Editor =
  | { type: "day"; code: string; title: string }
  | { type: "replace"; index: number; title: string }
  | { type: "time"; code: string; title: string }
  | { type: "dur" | "remind"; title: string }
  | { type: "until"; title: string }
  | { type: "move"; origin: string; date: string; title: string };

// Odak değişmeden gece yarısı geçerse pencereyi de yeni güne göre yenile.
function usePlanDate(day: number) {
  const [today, setToday] = useState(() => ymd(new Date()));
  useEffect(() => {
    const now = new Date();
    setToday(ymd(now));
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = setTimeout(() => setToday(ymd(new Date())), midnight.getTime() - now.getTime() + 100);
    return () => clearTimeout(timer);
  }, [day, today]);
  return today;
}

export function WeeklyPlan({ day, add }: { day: number; add: () => void }) {
  const { state, lang, updateState } = useAppStore();
  const palette = usePalette();
  const [editor, setEditor] = useState<Editor | null>(null);
  const plan: Plan = state.plan;
  const rotating = plan.mode === "rot";
  const order = plan.rot ?? [];
  const today = usePlanDate(day);
  const names = useMemo(() => new Map(state.programs.map(p => [String(p.id), programName(p as NamedProgram)])),
    [state, lang]);
  const rows = useMemo(() => upcomingPlan(state, today), [state, today]);
  const trained = useMemo(() => trainedDays(state), [state]);
  const close = () => setEditor(null);
  function change(action: PlanAction) {
    updateState(draft => { draft.plan = nextPlan(draft, action, Date.now()); });
    close();
  }

  function renderEditor() {
    if (!editor) return null;
    const { title } = editor;
    switch (editor.type) {
      case "day":
      case "replace": {
        const selected = editor.type === "day" ? plan.days[editor.code]?.prog ?? "" : order[editor.index];
        const options = [...names];
        if (editor.type === "day") options.unshift(["", t("programs.rest_day")]);
        return <Sheet title={title} close={close}>
          <ScrollView>
            {options.map(([id, name]) => <ListRow key={id} title={name}
              right={id === selected ? <AppText style={{ color: palette.primary }}>✓</AppText> : undefined}
              onPress={() => id === selected ? close() : change(editor.type === "day"
                ? { type: "day", code: editor.code, prog: id }
                : { type: "replace", index: editor.index, prog: id })} />)}
          </ScrollView>
        </Sheet>;
      }
      case "time":
        return <NumberEditor title={title} kind="time" close={close} value={plan.days[editor.code]?.time || "19:00"}
          save={time => change({ type: "time", code: editor.code, time })} />;
      case "dur":
      case "remind":
        return <NumberEditor title={title} kind={editor.type} close={close} value={String(plan[editor.type])}
          save={value => change({ type: editor.type, value })} />;
      case "until":
        return <DateEditor title={title} close={close} today={today} date={plan.until || ""}
          save={date => change({ type: "until", date })} />;
      case "move":
        return <DateEditor title={title} close={close} today={today} origin={editor.origin} date={editor.date}
          blocked={trained}
          save={to => change({ type: "move", origin: editor.origin, date: editor.date, to })} />;
    }
  }

  if (!names.size) return <Button style={{ marginHorizontal: space.lg }} icon="add"
    variant="primary" label={t("programs.add_program")} onPress={add} />;

  // Pencere sayfanın ScrollView'i dışında: yoksa klavye açıkken ilk dokunuşu sayfa yutar.
  return <>
  <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}>
    <Card style={{ gap: space.sm }}>
      <AppText variant="title">{t("html.plan_title")}</AppText>
      <Choices items={["fixed", "rot"] as const} value={plan.mode ?? "fixed"}
        label={id => t(id === "rot" ? "programs.mode_rot" : "programs.mode_fixed")}
        choose={mode => { if (mode !== (plan.mode ?? "fixed")) change({ type: "mode", mode }); }} />
      {WEEK_CODES.map(([code, js]) => {
        const d = plan.days[code], title = DAYS[js], time = d?.time || "19:00";
        const name = names.get(d?.prog) ?? t("programs.rest_day");
        return <View key={code} style={styles.row}>
          {rotating ? <Chip selected={!!d} label={title} tone="accent"
            onPress={() => change({ type: "toggle", code })} /> : <>
            <AppText variant="semi" style={{ minWidth: 32 }}>{t(`programs.wd_${code.toLowerCase()}`)}</AppText>
            <Button size="sm" style={{ flex: 1 }} label={name} accessibilityLabel={title + ", " + name}
              onPress={() => setEditor({ type: "day", code, title })} />
          </>}
          {rotating && <View style={{ flex: 1 }} />}
          {!!d && <Chip label={time} accessibilityLabel={title + ", " + t("html.time_label") + ", " + time}
            onPress={() => setEditor({ type: "time", code, title: title + " · " + t("html.time_label") })} />}
        </View>;
      })}
    </Card>
    {rotating && <Card style={{ gap: space.sm }}>
      <AppText variant="title">{t("programs.order")}</AppText>
      {order.map((id, index) => {
        const title = (index + 1) + ". " + (names.get(id) ?? t("mobile.program_fallback"));
        return <View key={index} style={styles.row}>
          <Button style={{ flex: 1 }} label={title} onPress={() => setEditor({ type: "replace", index, title })} />
          <IconButton icon="close" disabled={order.length < 2}
            accessibilityLabel={t("programs.order_remove") + ", " + title}
            onPress={() => change({ type: "remove", index })} />
        </View>;
      })}
      <Button icon="add" label={t("programs.order_add")} onPress={() => change({ type: "add" })} />
      {order.length > 1 && Object.keys(plan.days).length > 0 &&
        <Button variant="quiet" label={t("programs.order_shift")} onPress={() => change({ type: "shift" })} />}
    </Card>}
    <Card>
      <ListRow divider={false} title={t("history.duration")} right={<AppText>{plan.dur} {t("mobile.u_min_short")}</AppText>}
        onPress={() => setEditor({ type: "dur", title: t("html.dur_label") })} />
      <ListRow title={t("html.remind_label")} right={<AppText>{plan.remind
        ? plan.remind + " " + t("mobile.u_min_short") : t("html.streak_off")}</AppText>}
        onPress={() => setEditor({ type: "remind", title: t("html.remind_label") })} />
      <ListRow title={t("html.until_label")} subtitle={plan.until ? niceDate(plan.until) : t("html.until_none")}
        onPress={() => setEditor({ type: "until", title: t("html.until_label") })} />
    </Card>
    <Card style={{ gap: space.sm }}>
      <AppText variant="title">{t("mobile.plan_upcoming")}</AppText>
      {!rows.length && <AppText variant="muted">{t("mobile.plan_empty")}</AppText>}
      {rows.map(({ origin, date, time, p, done }) => {
        const name = names.get(p.id) ?? t("mobile.program_fallback");
        const subtitle = niceDate(date) + " · " + time + (origin !== date
          ? " · " + t("mobile.plan_origin", { date: shortDate(origin) }) : "");
        const action = t(done ? "mobile.plan_done" : "mobile.plan_move");
        return <ListRow key={origin} title={name} subtitle={subtitle}
          accessibilityLabel={[name, subtitle, action].join(", ")}
          right={<AppText variant="small" style={{ color: done ? palette.textMuted : palette.primary }}>
            {done ? action : "›"}
          </AppText>}
          onPress={done ? undefined : () => setEditor({ type: "move", origin, date, title: action + " · " + name })} />;
      })}
    </Card>
  </ScrollView>
  {renderEditor()}
  </>;
}
