import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { useMotion } from "./useMotion";

/** Level 0 is "no activity"; 1-4 are quartiles of the non-zero values. */
export const HEAT_COLORS = ["#1c1736", "#3b2f6e", "#5b4b9a", "#8b74d8", "#c4b5fd"] as const;

const ROWS = 7;
const GAP = 3;
const COLUMN_STAGGER = 22;

/** Map each value to a level 0-4: zero (or less) is 0, non-zero values by quartile of the non-zero set. */
export function heatLevels(values: number[]): number[] {
  const nonZero = values.filter((v) => v > 0).sort((x, y) => x - y);
  if (nonZero.length === 0) return values.map(() => 0);
  const q = (p: number) => nonZero[Math.floor(p * (nonZero.length - 1))];
  const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)];
  return values.map((v) => (v <= 0 ? 0 : v <= q1 ? 1 : v <= q2 ? 2 : v <= q3 ? 3 : 4));
}

type Props = {
  /** Daily values, column-major: each column is one week, Monday first. */
  values: number[];
  columns?: number;
  cellSize: number;
};

/** Activity calendar in five violet levels; columns fade in left to right. */
export function Heatmap({ values, columns = 18, cellSize }: Props) {
  const levels = heatLevels(values);
  const cols = Array.from({ length: columns }, (_, c) => levels.slice(c * ROWS, c * ROWS + ROWS));
  const active = values.filter((v) => v > 0).length;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Activity over ${values.length} days, ${active} active`}
      style={{ flexDirection: "row", gap: GAP }}
    >
      {cols.map((col, c) => (
        <Column key={c} index={c} levels={col} cellSize={cellSize} />
      ))}
    </View>
  );
}

function Column({ index, levels, cellSize }: { index: number; levels: number[]; cellSize: number }) {
  const { reduce } = useMotion();
  const fade = useSharedValue(reduce ? 1 : 0);

  useEffect(() => {
    if (reduce) {
      cancelAnimation(fade);
      fade.value = 1;
      return;
    }
    fade.value = withDelay(index * COLUMN_STAGGER, withTiming(1, { duration: 360, easing: Easing.out(Easing.quad) }));
    return () => cancelAnimation(fade);
  }, [reduce, index, fade]);

  const style = useAnimatedStyle(() => ({ opacity: fade.value }));

  return (
    <Animated.View style={[{ gap: GAP }, style]}>
      {levels.map((level, r) => (
        <View
          key={r}
          testID="heat-cell"
          style={{
            width: cellSize,
            height: cellSize,
            borderRadius: 2,
            backgroundColor: HEAT_COLORS[level],
            boxShadow: level === 4 ? "0 0 6px rgba(196, 181, 253, 0.45)" : undefined,
          }}
        />
      ))}
    </Animated.View>
  );
}
