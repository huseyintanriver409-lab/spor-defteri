import React, { memo, useRef } from "react";
import { StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import Svg, { G, Path } from "react-native-svg";
import { t } from "@spor-defteri/core/i18n";
import { FATIGUE_TIERS, muscleLabel, SESSION_TIERS } from "@spor-defteri/core/musclemap";
import { fonts, space, type Palette } from "../../theme";
import { ART } from "./bodyArt";
import {
  bodyColors, faceMuscles, hitMuscles, markers, maxRatio, regionParts, regionTier, sides,
  type Sex, type Side, type Tiers,
} from "./geometry";

export interface BodyMapProps {
  lang?: string;
  tiers: Tiers;
  sex: Sex;
  palette: Palette;
  onMuscles?: (muscles: string[]) => void;
  small?: boolean;
  sorenessMuscles?: readonly string[];
}

const Shape = memo(function Shape({ d, fill, stroke, dashed }: {
  d: string; fill: string; stroke: string; dashed: boolean;
}) {
  return <Path d={d} fill={fill} stroke={stroke} strokeWidth={1.2} strokeLinejoin="round"
    vectorEffect="non-scaling-stroke" strokeDasharray={dashed ? [3, 2] : undefined} />;
});

type FigureProps = BodyMapProps & { side: Side; caption: string };
function sameContent(a: BodyMapProps, b: BodyMapProps) {
  return a.sex === b.sex && a.palette === b.palette && a.small === b.small &&
    a.onMuscles === b.onMuscles &&
    (a.sorenessMuscles === b.sorenessMuscles ||
      (a.sorenessMuscles?.length === b.sorenessMuscles?.length &&
       !!a.sorenessMuscles?.every((m, i) => m === b.sorenessMuscles?.[i]))) &&
    (a.tiers === b.tiers || (Object.keys(a.tiers).length === Object.keys(b.tiers).length &&
      Object.keys(a.tiers).every(m => a.tiers[m] === b.tiers[m])));
}

const Drawing = memo(function Drawing({ sex, side, tiers, palette, sorenessMuscles }: FigureProps) {
  const vb = ART[sex][side][0];
  const size = Number(vb.split(" ")[3]) * 0.035;
  const colors = bodyColors(palette);
  return (
    <Svg width="100%" height="100%" viewBox={vb} preserveAspectRatio="xMidYMid meet" pointerEvents="none">
      {regionParts(sex, side).map(([key, ds, ms]) => {
        const tier = ms ? regionTier(ms, tiers) : "base";
        const dashed = tier === "assign-secondary";
        return ds.map((d, i) => (
          <Shape key={key + i} d={d} fill={colors[tier] ?? colors.yok}
            dashed={dashed} stroke={dashed ? palette.text : palette.bg} />
        ));
      })}
      {markers(sex, side, tiers, sorenessMuscles).map(({ muscle, risk, x, y }) => (
        <G key={muscle} transform={`translate(${x-size/2} ${y-size/2}) scale(${size/24})`}
          stroke={risk ? colors["g-hasar"] : "#D7263D"} strokeWidth={2}>
          <Path d="M12 2 23 22H1Z" fill={risk ? palette.bg : "#0B0B0B"} />
          <Path d="M12 8v7m0 3v1" fill="none" />
        </G>
      ))}
    </Svg>
  );
}, (a, b) => a.side === b.side && sameContent(a, b));

function Figure({ onMuscles, ...props }: FigureProps) {
  const { sex, side, caption, tiers, palette, sorenessMuscles } = props;
  const layout = useRef({ width: 0, height: 0 });
  const start = useRef<{ x: number; y: number } | null>(null);
  function move({ nativeEvent: e }: GestureResponderEvent) {
    const p = start.current;
    if (p && (e.touches.length > 1 || Math.hypot(e.pageX-p.x, e.pageY-p.y) > 8)) start.current = null;
  }
  function release(event: GestureResponderEvent) {
    move(event);
    if (!start.current) return;
    start.current = null;
    const { locationX, locationY } = event.nativeEvent;
    const { width, height } = layout.current;
    const ms = hitMuscles(sex, side, locationX, locationY, width, height);
    if (ms.length) onMuscles?.(ms);
  }
  const muscles = faceMuscles(sex, side);
  const sore = new Set(markers(sex, side, tiers, sorenessMuscles).filter(icon => !icon.risk).map(icon => icon.muscle));
  const labels = muscles.flatMap(m => {
    const tier = tiers[m];
    if (!tier || tier === "yok" || tier === "g-yok") return [];
    const label = tier.startsWith("g-")
      ? SESSION_TIERS.find(([id]) => id === tier.slice(2))?.[1]
      : FATIGUE_TIERS.find(([id]) => id === tier)?.[1];
    return label ? [muscleLabel(m) + " · " + label + (sore.has(m) ? " · " + t("bodymap.soreness") : "")] : [];
  });
  return (
    <View style={styles.figure} accessible accessibilityRole={onMuscles ? "button" : "image"}
      {...(onMuscles && {
        onAccessibilityTap: () => onMuscles(muscles),
        accessibilityActions: [{ name: "activate" }],
        onAccessibilityAction: ({ nativeEvent }) => {
          if (nativeEvent.actionName === "activate") onMuscles(muscles);
        },
      })}
      accessibilityLabel={[t("bodymap.view_aria", { side: caption }), ...labels].join(", ")}>
      <View style={styles.viewport} pointerEvents={onMuscles ? "box-only" : "none"}
        {...(onMuscles && {
          onLayout: e => { layout.current = e.nativeEvent.layout; },
          onStartShouldSetResponder: () => true,
          onResponderGrant: ({ nativeEvent: e }) => {
            start.current = e.touches.length === 1 ? { x: e.pageX, y: e.pageY } : null;
          },
          onResponderMove: move,
          onResponderRelease: release,
          onResponderTerminationRequest: () => true,
          onResponderTerminate: () => { start.current = null; },
        })}>
        <Drawing {...props} />
      </View>
      <Text style={[styles.caption, { color: palette.textMuted }]}>{caption}</Text>
    </View>
  );
}

export const BodyMap = memo(function BodyMap(props: BodyMapProps) {
  return (
    <View style={[styles.row, { maxWidth: props.small ? 220 : 340 }]} pointerEvents={props.onMuscles ? "auto" : "none"}>
      {sides.map(side => <Figure key={side} {...props} side={side} caption={t("bodymap." + side)} />)}
    </View>
  );
}, (a, b) => a.lang === b.lang && sameContent(a, b));

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.xs, width: "100%", alignSelf: "center", marginTop: space.xs },
  figure: { flex: 1, alignItems: "center" },
  viewport: { width: "100%", aspectRatio: maxRatio },
  caption: { fontFamily: fonts.semi, fontSize: 12.5, marginTop: 2 },
});
