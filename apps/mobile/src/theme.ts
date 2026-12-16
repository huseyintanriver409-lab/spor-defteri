export type ThemeMode = "system" | "dark" | "light";

export interface Palette {
  isDark: boolean;
  bg: string;
  card: string;
  cardAlt: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  success: string;
  warning: string;
  danger: string;
  chipBg: string;
  tabBar: string;
}

export const DARK_PALETTE: Palette = {
  isDark: true,
  bg: "#0B0E14",
  card: "#141923",
  cardAlt: "#1C2331",
  border: "#263042",
  text: "#F3F6FA",
  textMuted: "#93A1B7",
  primary: "#3B82F6",
  primaryText: "#FFFFFF",
  success: "#22C55E",
  warning: "#F59E0B",
  danger: "#EF4444",
  chipBg: "#1E293B",
  tabBar: "#10151F",
};

export const LIGHT_PALETTE: Palette = {
  isDark: false,
  bg: "#F4F6FA",
  card: "#FFFFFF",
  cardAlt: "#EDF1F7",
  border: "#D8E0EC",
  text: "#111827",
  textMuted: "#5B687D",
  primary: "#2563EB",
  primaryText: "#FFFFFF",
  success: "#16A34A",
  warning: "#D97706",
  danger: "#DC2626",
  chipBg: "#E5ECF6",
  tabBar: "#FFFFFF",
};

export function getPalette(
  mode: ThemeMode,
  systemScheme: "light" | "dark" | null | undefined,
): Palette {
  if (mode === "dark") return DARK_PALETTE;
  if (mode === "light") return LIGHT_PALETTE;
  return systemScheme === "light" ? LIGHT_PALETTE : DARK_PALETTE;
}
