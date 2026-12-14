import { LANG_KEY, lang, setLangStore, setSystemLangProvider, t } from "@spor-defteri/core/i18n";

// [data-i18n] textContent, [data-i18n-html] innerHTML, [data-i18n-title], [data-i18n-aria] (aria-label), [data-i18n-placeholder]
export function applyI18n(root: ParentNode = document): void {
  const each = (attr: string, fn: (el: HTMLElement, v: string) => void) =>
    root.querySelectorAll<HTMLElement>(`[${attr}]`).forEach(el => fn(el, t(el.getAttribute(attr)!)));
  each("data-i18n", (el, v) => { el.textContent = v; });
  each("data-i18n-html", (el, v) => { el.innerHTML = v; });
  each("data-i18n-title", (el, v) => { el.title = v; });
  each("data-i18n-aria", (el, v) => { el.setAttribute("aria-label", v); });
  each("data-i18n-placeholder", (el, v) => { (el as HTMLInputElement).placeholder = v; });
  document.documentElement.lang = lang();
}

export function initWebI18n(): void {
  if (typeof localStorage !== "undefined") {
    setLangStore({
      get: () => localStorage.getItem(LANG_KEY),
      set: (val: string) => localStorage.setItem(LANG_KEY, val),
    });
  }
  if (typeof navigator !== "undefined") {
    setSystemLangProvider(() => String(navigator.language || ""));
  }
  if (typeof document !== "undefined") {
    applyI18n(document);
  }
}
