import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { color, font } from "../theme/tokens";
import { useMotion } from "./useMotion";

export type StackedDatum = { label?: string; a: number; b: number };

type Props = {
  data: StackedDatum[];
  colorA: string;
  colorB: string;
  /** Height of the bar area in pt (labels sit below it). */
  height: number;
};

const STAGGER = 40;

/** Two-part bars (`a` at the base, `b` on top) that rise one after another. */
export function StackedBars({ data, colorA, colorB, height }: Props) {
  const max = Math.max(0, ...data.map((d) => Math.max(0, d.a) + Math.max(0, d.b)));
  const labelled = data.some((d) => d.label);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.row, { height }]}>
        <View style={styles.baseline} />
        {data.map((d, i) => (
          <Bar key={i} index={i} datum={d} max={max} height={height} colorA={colorA} colorB={colorB} />
        ))}
      </View>
      {labelled && (
        <View style={styles.labels}>
          {data.map((d, i) => (
            <Text key={i} style={styles.label} numberOfLines={1}>
              {d.label ?? ""}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

type BarProps = {
  index: number;
  datum: StackedDatum;
  max: number;
  height: number;
  colorA: string;
  colorB: string;
};

function Bar({ index, datum, max, height, colorA, colorB }: BarProps) {
  const { reduce } = useMotion();
  const rise = useSharedValue(reduce ? 1 : 0);

  useEffect(() => {
    if (reduce) {
      cancelAnimation(rise);
      rise.value = 1;
      return;
    }
    rise.value = withDelay(index * STAGGER, withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }));
    return () => cancelAnimation(rise);
  }, [reduce, index, rise]);

  const a = Math.max(0, datum.a);
  const b = Math.max(0, datum.b);
  const full = max > 0 ? ((a + b) / max) * height : 0;
  const style = useAnimatedStyle(() => ({ height: full * rise.value }));

  return (
    <View style={styles.slot}>
      <Animated.View style={[styles.bar, style]}>
        {b > 0 && <View style={{ flex: b, backgroundColor: colorB, opacity: 0.85 }} />}
        {b > 0 && a > 0 && <View style={styles.seam} />}
        {a > 0 && <View style={{ flex: a, backgroundColor: colorA }} />}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", gap: 3 },
  baseline: { position: "absolute", left: 0, right: 0, bottom: 0, height: 1, backgroundColor: color.line },
  slot: { flex: 1, height: "100%", justifyContent: "flex-end" },
  bar: { width: "100%", overflow: "hidden", borderTopLeftRadius: 1.5, borderTopRightRadius: 1.5 },
  seam: { height: 1, backgroundColor: color.ground },
  labels: { flexDirection: "row", gap: 3, marginTop: 4 },
  label: { flex: 1, textAlign: "center", fontFamily: font.mono, fontSize: 9, color: color.muted },
});
