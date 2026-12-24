import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, ScrollView, TextInput, View } from "react-native";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { t } from "@spor-defteri/core/i18n";
import { setGender } from "@spor-defteri/core/body-model";
import { experienceMode } from "@spor-defteri/core/recovery";
import { useAppStore } from "../../store/AppStoreContext";
import { ymd } from "@spor-defteri/core/dates";
import { ageOf, birthDate } from "../../store/profileActions";
import { useFocusedNow } from "../progress/useFocusedNow";
import { bodyweight } from "../../store/progressStats";
import { space } from "../../theme";
import { Sheet, styles } from "../progress/Common";
import { AppText, Button, Card, Input, ListRow, SectionTitle } from "../ui";

export function LinkRow({ title, href, first, value }: {
  title: string; href: "/tools" | "/equipment" | "/baseline" | "/measurements"; first?: boolean; value?: string;
}) {
  const router = useRouter();
  const { palette } = useAppStore();
  return <ListRow title={title} divider={!first} accessibilityLabel={[title, value].filter(Boolean).join(", ")}
    onPress={() => router.push(href as Href)} right={<View style={styles.row}>
      {value && <AppText variant="semi">{value}</AppText>}
      <Ionicons name="chevron-forward" color={palette.textMuted} size={18} />
    </View>} />;
}

function SelectRow({ title, value, options, change, first }: {
  title: string; value: string; options: Record<string, string>; change: (id: string) => void; first?: boolean;
}) {
  const { palette } = useAppStore();
  const [open, show] = useState(false);
  return <>
    <ListRow title={title} divider={!first} accessibilityLabel={title + ", " + options[value]}
      onPress={() => show(true)} right={<View style={[styles.row, { maxWidth: "60%" }]}>
        <AppText variant="muted" style={{ flexShrink: 1 }}>{options[value]}</AppText>
        <Ionicons name="chevron-down" size={16} color={palette.textMuted} />
      </View>} />
    {open && <Sheet title={title} close={() => show(false)}>
      <ScrollView>{Object.entries(options).map(([id, label]) =>
        <ListRow key={id} title={label} onPress={() => { change(id); show(false); }}
          right={id === value && <Ionicons name="checkmark" color={palette.primary} size={22} />} />)}
      </ScrollView>
    </Sheet>}
  </>;
}

function ProfileNumber({ field, label }: { field: "height" | "bw"; label: string }) {
  const { state, updateState } = useAppStore();
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const commit = useCallback(() => {
    if (pending.current === null) return;
    const value = pending.current.replace(",", ".").replace(/\.$/, "");
    pending.current = null;
    setDraft(null);
    if (value && !(Number(value) > 0)) return;
    updateState(s => {
      if (field === "bw" && s.body.some(b => b.weight)) return;
      s.profile[field] = value;
    });
  }, [field, updateState]);
  useFocusEffect(useCallback(() => {
    const listener = AppState.addEventListener("change", status => {
      if (status !== "active") commit();
    });
    return () => { listener.remove(); commit(); };
  }, [commit]));
  return <View style={{ flex: 1 }}>
    <Input label={label} value={draft ?? String(state.profile[field] ?? "")}
      keyboardType="decimal-pad"
      onBlur={commit} onSubmitEditing={commit} selectTextOnFocus onChangeText={v => {
        if (!/^\d*(?:[.,]\d*)?$/.test(v) || !Number.isFinite(Number(v.replace(",", ".")))) return;
        pending.current = v;
        setDraft(v);
      }} />
  </View>;
}

function AgeRow() {
  const { state, palette } = useAppStore();
  const [open, show] = useState(false);
  const today = ymd(new Date(useFocusedNow("day")));
  const age = ageOf(state.profile, today) || "–";
  const title = t("html.profile_age");
  return <>
    <ListRow title={title} accessibilityLabel={[title, age, t("profile.birth")].join(", ")}
      onPress={() => show(true)} right={<View style={styles.row}>
        <AppText variant="semi">{age}</AppText>
        <Ionicons name="chevron-forward" color={palette.textMuted} size={18} />
      </View>} />
    {open && <BirthSheet today={today} close={() => show(false)} />}
  </>;
}

function BirthSheet({ today, close }: { today: string; close: () => void }) {
  const { state, updateState } = useAppStore();
  const [y0 = "", m0 = "", d0 = ""] = (state.profile.birth || "").split("-");
  const [day, setDay] = useState<string>(d0);
  const [month, setMonth] = useState<string>(m0);
  const [year, setYear] = useState<string>(y0);
  const [wrong, setWrong] = useState(false);
  const dayRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  // Android'de pencere açılırken autoFocus klavyeyi getirmiyor; pencere yerleşince odaklanır.
  useEffect(() => {
    const timer = setTimeout(() => dayRef.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, []);
  const monthRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const yearRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const change = (set: (v: string) => void, size: number, next?: React.RefObject<React.ComponentRef<typeof TextInput> | null>) =>
    (v: string) => {
      const digits = v.replace(/\D/g, "").slice(0, size);
      set(digits);
      setWrong(false);
      if (digits.length === size) next?.current?.focus();
    };
  function save() {
    const birth = birthDate(day, month, year, today);
    if (birth === null) return setWrong(true);
    updateState(s => { s.profile.birth = birth; });
    close();
  }
  return <Sheet title={t("profile.birth")} close={close}>
    <View style={styles.row}>
      <View style={{ flex: 1 }}><Input ref={dayRef} label={t("profile.day")} placeholder="15" value={day}
        keyboardType="number-pad" selectTextOnFocus onChangeText={change(setDay, 2, monthRef)} /></View>
      <View style={{ flex: 1 }}><Input ref={monthRef} label={t("profile.month")} placeholder="6" value={month}
        keyboardType="number-pad" selectTextOnFocus onChangeText={change(setMonth, 2, yearRef)} /></View>
      <View style={{ flex: 1.4 }}><Input ref={yearRef} label={t("profile.year")} placeholder="2000" value={year}
        keyboardType="number-pad" selectTextOnFocus onChangeText={change(setYear, 4)} onSubmitEditing={save} /></View>
    </View>
    {wrong && <AppText variant="small" accessibilityLiveRegion="polite">{t("profile.birth_invalid")}</AppText>}
    <Button variant="primary" label={t("live.save")} onPress={save} />
  </Sheet>;
}

export function BodyPreferences() {
  const { state, updateState } = useAppStore();
  const weight = useMemo(() => state.body.some(b => b.weight) ? bodyweight(state) : null, [state]);
  const models = { m: t("html.gender_male"), f: t("html.gender_female") };
  const sex = state.profile.sex;
  return <>
    <SectionTitle label={t("html.profile_body_title")} />
    <Card>
      <View style={[styles.row, { marginBottom: space.sm }]}>
        <ProfileNumber field="height" label={t("html.profile_height")} />
        {weight === null && <ProfileNumber field="bw" label={t("html.body_weight")} />}
      </View>
      <AgeRow />
      {weight !== null && <LinkRow title={t("html.bodyweight_label")} href="/measurements"
        value={t("stats.kg_val", { n: weight })} />}
      <SelectRow title={t("html.sex_label")} value={sex}
        options={{ ...models, o: t("html.gender_other"), "": t("html.sex_none") }}
        change={id => updateState(s => setGender(s, id))} />
      {sex !== "m" && sex !== "f" && <SelectRow title={t("html.body_draw_label")}
        options={models} value={state.prefs.body} change={id => updateState(s => { s.prefs.body = id; })} />}
      <SelectRow title={t("settings.experience")} value={experienceMode(state.profile)}
        options={Object.fromEntries(["auto", "new", "back", "active"].map(id => [id, t("settings.exp_" + id)]))}
        change={id => updateState(s => { s.profile.exp = id; s.profile.expAt = Date.now(); })} />
      <LinkRow title={t("html.profile_measurements")} href="/measurements" />
    </Card>
    <SectionTitle label={t("html.goal_title")} />
    <Card>
      <SelectRow first title={t("html.goal_label")} value={String(state.goal)}
        options={Object.fromEntries([1,2,3,4,5,6,7].map(n => [n, t("settings.goal_days", { n })]))}
        change={id => updateState(s => { s.goal = Number(id); })} />
      <SelectRow title={t("html.streak_label")} value={state.streakMode}
        options={{ auto: t("html.streak_auto"), week: t("html.streak_week"), off: t("html.streak_off") }}
        change={id => updateState(s => { s.streakMode = id; })} />
    </Card>
  </>;
}

export function TrainingPreferences() {
  const { state, updateState } = useAppStore();
  return <>
    <SelectRow first title={t("html.focus_label")} value={state.prefs.focus}
      options={{ both: t("html.focus_both"), lift: t("html.focus_lift"), yoga: t("html.focus_yoga") }}
      change={id => updateState(s => { s.prefs.focus = id; })} />
    <SelectRow title={t("mobile.rest_default")} value={state.restAuto ? "auto" : String(state.rest)}
      options={{ auto: t("settings.rest_auto"), ...Object.fromEntries([30,45,60,90,120,150,180,240,300,state.rest]
        .map(n => [n, n + " " + t("log.u_sec")])) }}
      change={id => updateState(s => { s.restAuto = id === "auto"; s.rest = s.restAuto ? 90 : Number(id); })} />
  </>;
}
