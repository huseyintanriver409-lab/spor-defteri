import { lang } from "./i18n.ts";

// Tarih yardımcıları. Uygulama tarihleri yerel saatte "YYYY-MM-DD" metni olarak saklar.

const NAMES = {
  tr: {
    months: ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"],
    monthsLong: ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"],
    days: ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"],
  },
  en: {
    months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    monthsLong: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  },
} as const;

const lazyList = (pick: (l: "tr" | "en") => readonly string[]): readonly string[] =>
  new Proxy([] as string[], {
    get: (_t, key) => Reflect.get(pick(lang()), key),
    has: (_t, key) => key in pick(lang()),
    ownKeys: () => Reflect.ownKeys(pick(lang())),
    getOwnPropertyDescriptor: (_t, key) => Reflect.getOwnPropertyDescriptor(pick(lang()), key),
  });

// Dile göre adlar tembel (lazy) okunur: dil değişince güncel dili yansıtır.
export const MONTHS: readonly string[] = lazyList(l => NAMES[l].months);
export const MONTHS_LONG: readonly string[] = lazyList(l => NAMES[l].monthsLong);
export const DAYS: readonly string[] = lazyList(l => NAMES[l].days);

export const pad = (n: number | string): string => String(n).padStart(2, "0");
export const ymd = (d: Date): string => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const parse = (s: string): Date => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const niceDate = (s: string): string => {
  const d = parse(s), n = NAMES[lang()];
  return d.getDate() + " " + n.months[d.getMonth()] + " " + d.getFullYear() + ", " + n.days[d.getDay()];
};
export const shortDate = (s: string): string => {
  const d = parse(s);
  return d.getDate() + " " + NAMES[lang()].months[d.getMonth()];
};

// haftanın pazartesisi (00:00)
export function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
