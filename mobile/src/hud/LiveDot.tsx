import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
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

type State = "live" | "stale" | "off";

const SIZE = 8;
const FILL: Record<State, string> = { live: color.accent, stale: color.muted, off: color.track };
const LABEL: Record<State, string> = { live: "Live", stale: "Stale", off: "Offline" };

/** Connection indicator; a ring pulses outward while live. */
export function LiveDot({ state }: { state: State }) {
  const { reduce } = useMotion();
  const pulse = useSharedValue(0);
  const pulsing = state === "live" && !reduce;

  useEffect(() => {
    cancelAnimation(pulse);
    pulse.value = 0;
    if (!pulsing) return;
    pulse.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false);
    return () => cancelAnimation(pulse);
  }, [pulsing, pulse]);

  const ring = useAnimatedStyle(() => ({
    opacity: 0.6 * (1 - pulse.value),
    transform: [{ scale: 1 + pulse.value * 1.6 }],
  }));

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={LABEL[state]} style={styles.box}>
      {pulsing && <Animated.View style={[styles.dot, styles.ring, ring]} />}
      <View
        style={[
          styles.dot,
          { backgroundColor: FILL[state] },
          state === "live" && styles.liveGlow,
          state === "off" && styles.off,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: SIZE * 2, height: SIZE * 2, alignItems: "center", justifyContent: "center" },
  dot: { width: SIZE, height: SIZE, borderRadius: SIZE / 2 },
  ring: { position: "absolute", borderWidth: 1, borderColor: color.accent },
  liveGlow: { boxShadow: "0 0 6px rgba(167, 139, 250, 0.7)" },
  off: { borderWidth: 1, borderColor: color.line },
});
