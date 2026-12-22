import { ART, BOXES } from "./bodyArt";
import { inFill, type Box } from "./path";
import type { Palette } from "../../theme";

export type Sex = keyof typeof ART;
export type Side = "front" | "back";
export type Tiers = Record<string, string>;
export const sides = ["front", "back"] as const;

const REGION: Record<Side, Record<string, string[]>> = {
  front: {
    chest: ["Göğüs"], abs: ["Karın"], obliques: ["Oblik"], biceps: ["Biceps"], triceps: ["Triceps"],
    trapezius: ["Trapez"], deltoids: ["Ön Omuz", "Yan Omuz"], adductors: ["İç Bacak"],
    quadriceps: ["Quadriceps"], calves: ["Baldır"], tibialis: ["Baldır"], forearm: ["Önkol"],
  },
  back: {
    trapezius: ["Trapez"], "upper-back": ["Lat"], "lower-back": ["Bel"], deltoids: ["Arka Omuz", "Yan Omuz"],
    triceps: ["Triceps"], forearm: ["Önkol"], gluteal: ["Kalça"], hamstring: ["Hamstring"],
    adductors: ["İç Bacak"], calves: ["Baldır"],
  },
};
const SPLIT = { m: [0, 3], f: [0, 2] };
const RANK: Record<string, number> = {
  yok: 0, hazir: 1, toparlaniyor: 2, yorgun: 3, asiri: 4,
  "g-yok": 0, "g-dusuk": 1, "g-koruma": 2, "g-minimum": 3, "g-iyi": 4,
  "g-yuksek": 5, "g-maksimum": 6, "g-hasar": 7, sec: 1, "assign-main": 2, "assign-secondary": 1,
};

type Part = [string, string[], string[] | undefined];
const parts = new Map<string, Part[]>();
const boxes = new Map<string, Box>();
let index = 0;
export let maxRatio = 0;
for (const sex of Object.keys(ART) as Sex[]) {
  for (const side of sides) {
    const [vb, drawing] = ART[sex][side];
    const [, , w, h] = vb.split(" ").map(Number);
    maxRatio = Math.max(maxRatio, w / h);
    const order: Part[] = [], top: Part[] = [];
    for (const [slug, ds] of drawing) {
      for (const d of ds) boxes.set(d, BOXES[index++]);
      const ms = REGION[side][slug];
      if (side === "back" && slug === "upper-back") {
        const split = SPLIT[sex];
        order.push([slug, ds.filter((_, i) => !split.includes(i)), ms]);
        order.push([slug + "-x", ds.filter((_, i) => split.includes(i)), ["Rotator Manşet"]]);
      } else {
        (slug === "adductors" ? top : order).push([slug, ds, ms]);
      }
    }
    parts.set(sex + side, order.concat(top));
  }
}

export const regionParts = (sex: Sex, side: Side) => parts.get(sex + side)!;
export function faceMuscles(sex: Sex, side: Side) {
  return [...new Set(regionParts(sex, side).flatMap(([, ds, ms]) => ds.length && ms ? ms : []))];
}
export const pathBox = (d: string) => boxes.get(d)!;
export function regionTier(ms: string[], tiers: Tiers) {
  return ms.map(m => tiers[m] || "yok").reduce((a, b) => RANK[b] > RANK[a] ? b : a);
}
export function paintedTiers(sex: Sex, tiers: Tiers) {
  const visible = new Set<string>();
  for (const side of sides) {
    for (const [, ds, ms] of regionParts(sex, side)) {
      if (ms && ds.length) visible.add(regionTier(ms, tiers));
    }
  }
  return visible;
}

export function bodyColors(p: Palette): Record<string, string> {
  const secondary = [1, 3, 5].map(i => Math.round(
    parseInt(p.text.slice(i, i+2), 16)*0.32 + parseInt(p.card.slice(i, i+2), 16)*0.68,
  ));
  return {
    hazir: p.success, toparlaniyor: p.warning, yorgun: p.danger, sec: p.accentLine,
    "assign-main": p.text, "assign-secondary": "rgb(" + secondary.join(",") + ")",
    ...(p.isDark ? {
      yok: "#3A3F48", base: "#0E0F10", teal: "#2dd4bf", asiri: "#d946ef",
      "g-dusuk": "#3B82F6", "g-koruma": "#22C55E", "g-minimum": "#FACC15", "g-iyi": "#F97316",
      "g-yuksek": "#F04452", "g-maksimum": "#94302F", "g-hasar": "#A855F7",
    } : {
      yok: "#BFC4CC", base: "#8B929B", teal: "#0d9488", asiri: "#a21caf",
      "g-dusuk": "#1D4ED8", "g-koruma": "#15803D", "g-minimum": "#A17A00", "g-iyi": "#C54B0B",
      "g-yuksek": "#C81D35", "g-maksimum": "#6E1F1F", "g-hasar": "#7E22CE",
    }),
  };
}

export function markers(sex: Sex, side: Side, tiers: Tiers, soreness: readonly string[] = []) {
  const front = new Set(faceMuscles(sex, "front"));
  const largest = new Map<string, Box>();
  const area = ([l, t, r, b]: Box) => (r-l)*(b-t);
  for (const [, ds, ms] of regionParts(sex, side)) {
    for (const m of ms || []) {
      if (side === "back" && front.has(m)) continue;
      if (tiers[m] !== "g-hasar" && !(tiers[m] === "toparlaniyor" && soreness.includes(m))) continue;
      for (const d of ds) {
        const prev = largest.get(m), box = pathBox(d);
        if (!prev || area(box) > area(prev)) largest.set(m, box);
      }
    }
  }
  return Array.from(largest, ([muscle, [l, t, r, b]]) => ({
    muscle, risk: tiers[muscle] === "g-hasar", x: (l+r)/2, y: (t+b)/2,
  }));
}

const FINGER_PX = 22;
const directions = Array.from({ length: 16 }, (_, k) => [Math.cos(k*Math.PI/8), Math.sin(k*Math.PI/8)]);
export function hitMuscles(sex: Sex, side: Side, x: number, y: number, width: number, height: number) {
  if (!(width > 0 && height > 0)) return [];
  const [left, top, w, h] = ART[sex][side][0].split(" ").map(Number);
  const scale = Math.min(width/w, height/h);
  const px = left + (x - (width - w*scale)/2)/scale;
  const py = top + (y - (height - h*scale)/2)/scale;
  const radius = 2*FINGER_PX/scale;
  const nearby: { d: string; ms: string[]; box: Box }[] = [];
  for (const [, ds, ms] of regionParts(sex, side)) {
    if (!ms) continue;
    for (const d of ds) {
      const box = pathBox(d), [l, t, r, b] = box;
      if (px+radius >= l && px-radius <= r && py+radius >= t && py-radius <= b) nearby.push({ d, ms, box });
    }
  }
  const out = new Set<string>();
  function sample(u: number, v: number, mode: "own" | "near" | "fallback") {
    for (let i = 0; i < nearby.length; i++) {
      const { d, ms, box: [l, t, r, b] } = nearby[mode === "own" ? nearby.length-1-i : i];
      if (u < l || u > r || v < t || v > b || out.has(ms[0])) continue;
      if (!inFill(d, u, v)) continue;
      for (const m of ms) out.add(m);
      if (mode !== "near" || out.size >= 5) break;
    }
  }
  sample(px, py, "own");
  for (let dist = 3; dist <= FINGER_PX && out.size < 5; dist += 3) {
    for (const [dx, dy] of directions) {
      sample(px + dx*dist/scale, py + dy*dist/scale, "near");
      if (out.size >= 5) break;
    }
  }
  for (let dist = FINGER_PX; dist <= FINGER_PX*2 && !out.size; dist += 4) {
    for (const [dx, dy] of directions) {
      sample(px + dx*dist/scale, py + dy*dist/scale, "fallback");
      if (out.size) break;
    }
  }
  return Array.from(out).slice(0, 5);
}
