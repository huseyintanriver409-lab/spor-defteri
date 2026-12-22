// node --experimental-strip-types scripts/mobile-bodyart.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { ART } from "../apps/web/src/app/bodyart.js";
import { bounds } from "../apps/mobile/src/components/body/path.ts";

const source = readFileSync(new URL("../apps/web/src/app/bodyart.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const license = source.match(/^\/\*![\s\S]*?\*\//)?.[0];
if (!license?.includes("MIT License")) throw Error("Missing artwork license");
const boxes = Object.values(ART).flatMap(model => Object.values(model).flatMap(([, regions]) =>
  regions.flatMap(([, paths]) => paths.map(d => bounds(d).map(n => Number(n.toFixed(6)))))));
writeFileSync(new URL("../apps/mobile/src/components/body/bodyArt.ts", import.meta.url),
  license + '\n// scripts/mobile-bodyart.mjs ile üretilir. Elle değiştirmeyin.\n' +
  'import type { Box } from "./path";\n' +
  'type Drawing = [string, [string, string[]][]];\n' +
  'export const ART: Record<"m" | "f", Record<"front" | "back", Drawing>> = ' + JSON.stringify(ART) + ';\n' +
  'export const BOXES: Box[] = ' + JSON.stringify(boxes) + ';\n');
