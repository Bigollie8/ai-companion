import { useEffect, useId, useState, type ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, Path, Pattern, Rect } from "react-native-svg";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { color } from "../theme/tokens";
import { useMotion } from "./useMotion";

const CELL = 24;
const MAJOR = CELL * 4;
const SCAN_MS = 6000;

type Props = { children?: ReactNode; style?: StyleProp<ViewStyle> };

/** Full-bleed ground: faint 24-pt grid with crosshair marks and a slow scanline. Static under Reduce Motion. */
export function Backdrop({ children, style }: Props) {
  const { reduce } = useMotion();
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [height, setHeight] = useState(0);
  const scan = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(scan);
    scan.value = 0;
    if (reduce || height === 0) return;
    scan.value = withRepeat(withTiming(1, { duration: SCAN_MS, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(scan);
  }, [reduce, height, scan]);

  const scanStyle = useAnimatedStyle(() => ({ transform: [{ translateY: scan.value * height }] }));
  const onLayout = (e: LayoutChangeEvent) => setHeight(Math.round(e.nativeEvent.layout.height));

  return (
    <View style={[styles.root, style]} onLayout={onLayout}>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill}
      >
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern id={`grid${id}`} width={CELL} height={CELL} patternUnits="userSpaceOnUse">
              <Path d={`M${CELL} 0H0V${CELL}`} stroke={color.lineSoft} strokeWidth={1} fill="none" />
            </Pattern>
            <Pattern id={`mark${id}`} width={MAJOR} height={MAJOR} patternUnits="userSpaceOnUse">
              <Path d="M-3 0H3M0 -3V3" stroke={color.accent} strokeWidth={1} fill="none" />
              <Path d={`M${MAJOR - 3} 0H${MAJOR + 3}M${MAJOR} -3V3`} stroke={color.accent} strokeWidth={1} fill="none" />
              <Path d={`M-3 ${MAJOR}H3M0 ${MAJOR - 3}V${MAJOR + 3}`} stroke={color.accent} strokeWidth={1} fill="none" />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#grid${id})`} opacity={0.35} />
          <Rect width="100%" height="100%" fill={`url(#mark${id})`} opacity={0.14} />
        </Svg>
        {!reduce && height > 0 && <Animated.View style={[styles.scan, scanStyle]} />}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ground, overflow: "hidden" },
  scan: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: "rgba(167, 139, 250, 0.08)",
    boxShadow: "0 0 18px 6px rgba(167, 139, 250, 0.08)",
  },
});
