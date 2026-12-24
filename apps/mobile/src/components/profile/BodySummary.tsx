import React, { useMemo } from "react";
import { t } from "@spor-defteri/core/i18n";
import { useAppStore } from "../../store/AppStoreContext";
import { bodyKeys, type BodyKey } from "../../store/profileActions";
import { Card } from "../ui";
import { Stats } from "../progress/Common";
import { LinkRow } from "./Preferences";

export function unit(key: BodyKey) {
  if (key === "fat") return "%";
  return t(key === "weight" ? "library.u_kg" : key === "balance" ? "library.u_sec" : "library.u_cm");
}

export function BodySummary() {
  const { state, lang } = useAppStore();
  const values = useMemo(() => {
    const latest = new Map<BodyKey, { date: string; value: number }>();
    for (const row of state.body) for (const key of bodyKeys) {
      if (row[key] != null && row.date > (latest.get(key)?.date ?? "")) latest.set(key, { date: row.date, value: row[key] });
    }
    const result: [string, string][] = [];
    for (const key of bodyKeys) {
      if (state.prefs.focus === "lift" && (key === "reach" || key === "balance")) continue;
      const item = latest.get(key);
      if (item) result.push([t("library.m_" + key), item.value + " " + unit(key)]);
    }
    return result;
  }, [state.body, state.prefs.focus, lang]);
  return <Card>
    {!!values.length && <Stats values={values} />}
    <LinkRow first title={t("html.profile_measurements")} href="/measurements" />
  </Card>;
}
