export type ThemeMode = "system" | "dark" | "light";

/** Değerler apps/web/src/styles.css ile birebir aynıdır. */
export interface Palette {
  isDark: boolean;
  bg: string;
  card: string;
  cardAlt: string; // web --card2
  card3: string;
  border: string; // web --line
  line2: string;
  text: string;
  textMuted: string;
  faint: string;
  primary: string; // web --accent: yalnız ana düğme ve seçili durum
  primaryText: string; // web --accent-ink
  accentPress: string;
  soft: string;
  accentLine: string;
  success: string; // web --good
  goodSoft: string;
  warning: string;
  warnSoft: string;
  danger: string;
  dangerSoft: string;
  overlay: string;
  chipBg: string;
  tabBar: string;
}

export const DARK_PALETTE: Palette = {
  isDark: true,
  bg: "#0B0B0B",
  card: "#161515",
  cardAlt: "#1E1D1C",
  card3: "#272523",
  border: "#2A2827",
  line2: "#3A3735",
  text: "#F2EDE4",
  textMuted: "#9C958B",
  faint: "#6E685F",
  primary: "#D7263D",
  primaryText: "#FFF4F2",
  accentPress: "#B81D33",
  soft: "rgba(215,38,61,0.15)",
  accentLine: "rgba(215,38,61,0.45)",
  success: "#3DDC84",
  goodSoft: "rgba(61,220,132,0.14)",
  warning: "#FFC53D",
  warnSoft: "rgba(255,197,61,0.14)",
  danger: "#FF5D5D",
  dangerSoft: "rgba(255,93,93,0.14)",
  overlay: "rgba(0,0,0,0.6)",
  chipBg: "#1E1D1C",
  tabBar: "#0B0B0B",
};

export const LIGHT_PALETTE: Palette = {
  isDark: false,
  bg: "#F4F1EA",
  card: "#FFFFFF",
  cardAlt: "#EFEBE2",
  card3: "#E6E1D6",
  border: "#D9D3C6",
  line2: "#C9C2B3",
  text: "#1C1C1A",
  textMuted: "#5F5B52",
  faint: "#8C867A",
  primary: "#B81D33",
  primaryText: "#FFFFFF",
  accentPress: "#9A1729",
  soft: "rgba(184,29,51,0.1)",
  accentLine: "rgba(184,29,51,0.4)",
  success: "#15A34A",
  goodSoft: "rgba(21,163,74,0.1)",
  warning: "#C27A00",
  warnSoft: "rgba(194,122,0,0.1)",
  danger: "#DC2626",
  dangerSoft: "rgba(220,38,38,0.08)",
  overlay: "rgba(10,10,12,0.45)",
  chipBg: "#EFEBE2",
  tabBar: "#F4F1EA",
};

/** Web gibi: "system" cihaz ayarını izler, ayar bilinmiyorsa koyu. */
export function getPalette(
  mode: ThemeMode,
  systemScheme: "light" | "dark" | null | undefined,
): Palette {
  if (mode === "dark") return DARK_PALETTE;
  if (mode === "light") return LIGHT_PALETTE;
  return systemScheme === "light" ? LIGHT_PALETTE : DARK_PALETTE;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const fontSize = {
  caption: 12,
  small: 13,
  chip: 13.5,
  body: 15,
  input: 16,
  xl: 18,
  title: 28,
  number: 35,
  stepper: 38,
  display: 40,
} as const;

export const radius = { sm: 8, lg: 18 } as const;

/** Pah (kesik köşe) boyları. */
export const cut = { sm: 4, md: 7, lg: 10 } as const;

/** En küçük dokunma alanı (dp). */
export const TOUCH = 44;

/**
 * Sabit (static) Archivo dosyaları; app/_layout.tsx yükler.
 * Ağırlık aileyle seçilir: fontWeight verme (Android sahte kalınlaştırır).
 */
export const fonts = {
  body: "Archivo-Regular",
  semi: "Archivo-SemiBold",
  display: "Archivo-Display",
} as const;
