import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { color } from "../theme/tokens";
import { chartA11y } from "./StackedBars";
import { useMotion } from "./useMotion";

type Props = {
  parts: { value: number; color: string }[];
  height: number;
  /** Spoken summary, e.g. "Claude 62 percent, Codex 38 percent". Without it the bar is hidden from VoiceOver. */
  accessibilityLabel?: string;
};

/** Proportional horizontal bar that wipes in from the left. */
export function SplitBar({ parts, height, accessibilityLabel }: Props) {
  const { reduce } = useMotion();
  const wipe = useSharedValue(reduce ? 1 : 0);

  useEffect(() => {
    if (reduce) {
      cancelAnimation(wipe);
      wipe.value = 1;
      return;
    }
    wipe.value = withTiming(1, { duration: 800, easing: Easing.out(Easing.cubic) });
    return () => cancelAnimation(wipe);
  }, [reduce, wipe]);

  const style = useAnimatedStyle(() => ({ width: `${wipe.value * 100}%` }));
  const shown = parts.filter((p) => p.value > 0);

  return (
    <View
      {...chartA11y(accessibilityLabel)}
      style={[styles.track, { height, borderRadius: height / 2 }]}
    >
      <Animated.View style={[styles.fill, style]}>
        {shown.map(({ value, color: tint }, i) => (
          <View key={i} style={{ flex: value, backgroundColor: tint, marginLeft: i > 0 ? 1 : 0 }} />
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { backgroundColor: color.track, overflow: "hidden" },
  fill: { flexDirection: "row", height: "100%" },
});
