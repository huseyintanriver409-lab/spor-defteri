/* Çeviri altyapısı (DOM'suz, bağımlılıksız; web, React Native, node/MCP'de doğrudan import edilebilir).
   Sözlükler: packages/core/src/i18n/<tr|en>/<ad_alani>.ts, her biri `export default { anahtar: "metin" }`; ad alanları
   packages/core/src/i18n/<dil>/index.ts içinde toplanır. Yeni ad alanı: iki dilde dosya aç + iki index'e birer satır ekle.
   Anahtar "ad_alani.anahtar" biçimindedir; küçük harf ve alt çizgi. HTML içeren metnin anahtarı "_html" ile biter
   (data-i18n-html / innerHTML). Çoğul için ayrı anahtar (ör. set_one, set_many). Yer tutucu: {ad}, t(k, {ad: 3}).
   Geri düşüş: etkin dil -> tr -> anahtarın kendisi. Dil tercihi cihaza özeldir (Drive'a eşitlenmez); platform açılışta
   setLangStore ve setSystemLangProvider ile kendi depolama/sistem dili adaptörünü bağlar. */
import trDict from "./i18n/tr/index.ts";
import enDict from "./i18n/en/index.ts";

export type Lang = "tr" | "en";
export type LangPref = "system" | "tr" | "en";
export const LANGS: readonly Lang[] = ["tr", "en"];
export const LANG_KEY = "sporDefteri.lang";

export interface LangStore {
  get(): string | null;
  set(val: string): void;
}

const DICTS: Record<Lang, Record<string, Record<string, string>>> = { tr: trDict, en: enDict };

let langStore: LangStore | null = null;
let systemLangProvider: (() => string) | null = null;
let memPref: LangPref | null = null;
const listeners = new Set<(lang: Lang) => void>();

function notify(next: Lang): void {
  for (const fn of [...listeners]) fn(next);
}

export const detectLang = (navLang?: string): Lang => (navLang || "").toLowerCase().startsWith("tr") ? "tr" : "en";

export function setLangStore(store: LangStore | null): void {
  const prev = lang();
  langStore = store;
  if (store === null) memPref = null;
  const next = lang();
  if (next !== prev) notify(next);
}

export function setSystemLangProvider(fn: (() => string) | null): void {
  const prev = lang();
  systemLangProvider = fn;
  const next = lang();
  if (next !== prev) notify(next);
}

export function onLangChange(fn: (lang: Lang) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function getLangPref(): LangPref {
  if (langStore) {
    try {
      const v = langStore.get();
      if (v === "tr" || v === "en" || v === "system") return v;
    } catch { /* yok say */ }
  } else if (memPref) {
    return memPref;
  }
  return systemLangProvider ? "system" : "tr";
}

export function setLangPref(p: LangPref): void {
  const prev = lang();
  if (langStore) {
    try { langStore.set(p); } catch { /* yok say */ }
  } else {
    memPref = p;
  }
  const next = lang();
  if (next !== prev) notify(next);
}

export function lang(): Lang {
  const p = getLangPref();
  if (p === "tr" || p === "en") return p;
  if (systemLangProvider) {
    try { return detectLang(systemLangProvider()); } catch { /* yok say */ }
  }
  return "tr";
}

export const locale = (): string => lang() === "tr" ? "tr-TR" : "en-US";

export const t = (key: string, vars?: Record<string, string | number>): string => tIn(lang(), key, vars);

// Etkin dili değiştirmeden (dinleyici tetiklemeden) belirli bir dildeki metin.
export function tIn(language: Lang, key: string, vars?: Record<string, string | number>): string {
  const i = key.indexOf("."), ns = key.slice(0, i), k = key.slice(i + 1);
  let s = i < 0 ? undefined : DICTS[language][ns]?.[k] ?? DICTS.tr[ns]?.[k];
  if (s === undefined) s = key;
  return vars ? s.replace(/\{(\w+)\}/g, (m, n) => n in vars ? String(vars[n]) : m) : s;
}

// Hermes'te her değer için yeni bir Intl biçimleyicisi oluşturmak pahalıdır.
const numbers = new Map<string, Intl.NumberFormat>();
const dates = new Map<string, Intl.DateTimeFormat>();
function formatKey(loc: string, opts?: object): string {
  return opts ? loc + JSON.stringify(opts, Object.keys(opts).sort()) : loc;
}

export function fmtNum(n: number, opts?: Intl.NumberFormatOptions): string {
  const loc = locale(), key = formatKey(loc, opts);
  let formatter = numbers.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(loc, opts);
    numbers.set(key, formatter);
  }
  return formatter.format(n);
}

export function fmtDate(d: Date | number, opts?: Intl.DateTimeFormatOptions): string {
  const loc = locale(), key = formatKey(loc, opts);
  let formatter = dates.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(loc, opts);
    dates.set(key, formatter);
  }
  return formatter.format(d);
}

const FOLD_MAP: Record<string, string> = {
  ç: "c", Ç: "c",
  ğ: "g", Ğ: "g",
  ı: "i", İ: "i",
  ö: "o", Ö: "o",
  ş: "s", Ş: "s",
  ü: "u", Ü: "u",
};

// Arama için: dile duyarlı küçültme (görünen metin için de kullanılabilir)
export const lower = (s: string): string => s.toLocaleLowerCase(lang());
// Arama karşılaştırması: küçült, Türkçe/aksanlı karakterleri güvenli şekilde katla (Incline = incline = İncline, şınav = sinav)
export function searchFold(s: string): string {
  const mapped = String(s || "").replace(/[çÇğĞıİöÖşŞüÜ]/g, ch => FOLD_MAP[ch] ?? ch);
  // Türkçe harfler zaten katlandı; dile duyarlı küçültme (Hermes'te pahalı) gerekmez.
  const lowered = mapped.toLowerCase();
  if (/^[\x00-\x7f]*$/.test(lowered)) return lowered;
  const nfd = typeof lowered.normalize === "function" ? lowered.normalize("NFD") : lowered;
  return nfd.replace(/[\u0300-\u036f]/g, "");
}

export const tCount = (key: string, n: number): string => t(n === 1 ? key + "_one" : key, { n });
