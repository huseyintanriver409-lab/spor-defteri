import React, { useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type ViewProps } from "react-native";
import Svg, { Path } from "react-native-svg";

export interface CutBoxProps extends ViewProps {
  /** Sağ üst pah (dp). */
  cutTR?: number;
  /** Sol alt pah (dp). */
  cutBL?: number;
  fill?: string;
  stroke?: string;
}

/**
 * Pahlı zemin + 1 dp çerçeve. Ölçülene kadar (ve pah yoksa) düz dikdörtgen çizer;
 * çerçeve kalınlığı hep aynı olduğu için yerleşim kaymaz.
 */
export function CutBox({
  cutTR = 0,
  cutBL = 0,
  fill = "transparent",
  stroke,
  style,
  children,
  onLayout,
  ...rest
}: CutBoxProps) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const hasCut = cutTR > 0 || cutBL > 0;
  const drawn = hasCut && size.w > 0 && size.h > 0;

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    onLayout?.(e);
  };

  const s = 0.5; // 1 dp çizginin yarısı
  const { w, h } = size;
  const d = drawn
    ? `M${s} ${s}H${w - cutTR}L${w - s} ${cutTR}V${h - s}H${cutBL}L${s} ${h - cutBL}Z`
    : "";

  return (
    <View
      {...rest}
      onLayout={handleLayout}
      style={[
        style,
        styles.frame,
        {
          backgroundColor: drawn ? "transparent" : fill,
          borderColor: drawn ? "transparent" : (stroke ?? "transparent"),
        },
      ]}
    >
      {drawn ? (
        <View pointerEvents="none" style={[styles.layer, { width: w, height: h }]}>
          <Svg width={w} height={h}>
            <Path d={d} fill={fill} stroke={stroke ?? "none"} strokeWidth={1} />
          </Svg>
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: 1 },
  layer: { position: "absolute", top: -1, left: -1 },
});
