import { expect, it } from "vitest";
import { setLangPref } from "@spor-defteri/core/i18n";
import { readSet, setText } from "../apps/mobile/src/store/setText";

it("boş alan set olarak yazılmaz", () => {
  expect(readSet(0, 0, false, false)).toHaveProperty("error");
  expect(readSet(60, 0, false, false)).toHaveProperty("error");
  expect(readSet(0, 0, true, false)).toHaveProperty("error");
  expect(readSet(0, 0, false, true)).toHaveProperty("error");
});
it("kilosuz tekrar, süre ve yalnız süreli ya da ondalık mesafeli kardiyo korunur", () => {
  expect(readSet(0, 12, false, false)).toEqual({ w: 0, r: 12 });
  expect(readSet(0, 45, true, false)).toEqual({ w: 0, sec: 45 });
  expect(readSet(30, 0, false, true)).toEqual({ w: 30, r: 0 });
  expect(readSet(30, 5.2, false, true)).toEqual({ w: 30, r: 5.2 });
});
it("kardiyo dk/km, diğerleri kg × tekrar yazılır", () => {
  setLangPref("tr");
  expect(setText({ w: 30, r: 5.2 }, true)).toBe("30 dk · 5,2 km");
  expect(setText({ w: 30, r: 0 }, true)).toBe("30 dk");
  expect(setText({ w: 62.5, r: 8 }, false)).toBe("62,5 kg × 8");
  expect(setText({ w: 0, r: 0, sec: 45 }, false)).toBe("45 sn");
});
