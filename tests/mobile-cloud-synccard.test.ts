// SyncCard anahtar satırlarının ekran okuyucu bilgisi. Cihaz ve RN yok: bileşen TypeScript ile
// çevrilip sahte modüllerle düz işlev olarak çağrılır.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import ts from "typescript";
import * as i18n from "@spor-defteri/core/i18n";
import { emptyDevice } from "../apps/mobile/src/cloud/device.ts";
import * as runtime from "../apps/mobile/src/cloud/runtime.ts";

let status: any, gcal = { log: false, plan: false };

const element = (type: any, props: any, ...children: any[]) =>
  ({ type, props: { ...props, ...(children.length ? { children } : {}) } });
const react = { createElement: element, Fragment: "Fragment", useState: (value: unknown) => [value, () => {}] };

const fakes: Record<string, any> = {
  react: { __esModule: true, default: react, ...react },
  "react-native": {
    ActivityIndicator: "ActivityIndicator", Pressable: "Pressable", Switch: "Switch", View: "View",
    StyleSheet: { create: (s: unknown) => s },
  },
  "@spor-defteri/core/i18n": i18n,
  "../../cloud/CloudContext": { useCloud: () => ({ engine: {} }), useCloudStatus: () => status },
  "../../cloud/runtime": runtime,
  "../../store/AppStoreContext": { useAppStore: () => ({ state: { gcal }, palette: {} }), usePalette: () => ({}) },
  "../../theme": { space: {}, TOUCH: 48 },
  "../progress/useFocusedNow": { useFocusedNow: () => 0 },
  "../showAlert": { showAlert: () => {} },
};

const source = (path: string) => new URL("../apps/mobile/src/components/" + path, import.meta.url);
function load(file: URL, modules: Record<string, any>): any {
  const js = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} as any };
  new Function("require", "module", "exports", js)((id: string) => {
    if (id in modules) return modules[id];
    if (id.startsWith("./")) return load(new URL(id + ".tsx", file), modules);
    throw new Error("beklenmeyen içe aktarma: " + id);
  }, module, module.exports);
  return module.exports;
}
const ui = {
  AppText: "AppText", Button: "Button", Card: "Card", SectionTitle: "SectionTitle",
  ListRow: load(source("ui/ListRow.tsx"), {
    ...fakes, "../../store/AppStoreContext": fakes["../../store/AppStoreContext"], "./AppText": { AppText: "AppText" },
  }).ListRow,
};
const { SyncCard } = load(source("settings/SyncCard.tsx"), { ...fakes, "../ui": ui, "../ui/AppText": { AppText: "AppText" } });

interface Seen { type: string; props: any; hidden: boolean }
function walk(node: any, out: Seen[], hidden = false): Seen[] {
  if (Array.isArray(node)) node.forEach(n => walk(n, out, hidden));
  else if (node?.props) {
    if (typeof node.type === "function") return walk(node.type(node.props), out, hidden);
    const off = hidden || node.props.importantForAccessibility === "no-hide-descendants";
    out.push({ type: node.type, props: node.props, hidden: off });
    walk(node.props.children, out, off);
    walk(node.props.right, out, off);
  }
  return out;
}
function render(change: object, calendar = { log: false, plan: false }) {
  status = {
    device: emptyDevice(), busy: false, drive: null, notita: null, calendar: null, calendarTarget: null,
    received: 0, ...change,
  };
  gcal = calendar;
  const seen = walk(SyncCard(), []);
  return {
    rows: seen.filter(n => !n.hidden && n.props.accessibilityRole === "switch"),
    switches: seen.filter(n => n.type === "Switch"),
  };
}

describe("eşitleme kartı erişilebilirliği", () => {
  it("anahtar satırı tek odaktır: switch rolü ve açık/kapalı, meşgul durumu", () => {
    const device = { ...emptyDevice(), on: true, notita: { ...emptyDevice().notita, on: true } };
    const { rows, switches } = render({ device, calendarTarget: true });
    expect(rows.map(r => r.props.accessibilityState)).toEqual([
      { checked: true, disabled: false, busy: false },
      { checked: true, disabled: true, busy: true },
    ]);
    expect(rows.map(r => r.props.accessibilityLabel)).toEqual(["Notita", i18n.t("html.cal_title")]);
    expect(switches.map(s => s.hidden)).toEqual([true, true]);
  });

  it("bağlı değilken kapalı ve pasif", () => {
    const { rows } = render({}, { log: true, plan: true });
    expect(rows.map(r => r.props.accessibilityState)).toEqual([
      { checked: false, disabled: true, busy: false },
      { checked: false, disabled: true, busy: false },
    ]);
  });
});
