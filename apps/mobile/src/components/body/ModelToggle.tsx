import React from "react";
import { t } from "@spor-defteri/core/i18n";
import { IconButton } from "../ui/IconButton";
import type { Sex } from "./geometry";

export interface ModelToggleProps {
  sex: Sex;
  onChange: (next: Sex) => void;
}

export function ModelToggle({ sex, onChange }: ModelToggleProps) {
  const model = t(sex === "f" ? "html.gender_female" : "html.gender_male");
  return (
    <IconButton icon="sync-outline" iconSize={18} onPress={() => onChange(sex === "f" ? "m" : "f")}
      accessibilityLabel={t("html.body_model_toggle") + " (" + t("html.body_model_now", { model }) + ")"} />
  );
}
