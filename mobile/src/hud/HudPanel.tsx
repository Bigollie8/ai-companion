import { useEffect, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { color, space } from "../theme/tokens";
import { SectionLabel } from "./SectionLabel";
import { useMotion } from "./useMotion";

type Props = {
  title?: string;
  /** Right side of the header row (a LiveDot, a value, a link). */
  right?: ReactNode;
  tone?: "default" | "attention";
  /** Entrance delay in ms; use `stagger(i)` for a group of panels. */
  delay?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

const BRACKET = 10;
const CORNER = 4;

/** Hairline panel with corner brackets. Fades in with a 10-pt rise after `delay`; `attention` breathes a soft glow. */
export function HudPanel({ title, right, tone = "default", delay = 0, style, children }: Props) {
  const { reduce } = useMotion();
  const attention = tone === "attention";
  const enter = useSharedValue(reduce ? 1 : 0);
  const glow = useSharedValue(0.35);

  useEffect(() => {
    if (reduce) {
      cancelAnimation(enter);
      enter.value = 1;
      return;
    }
    enter.value = withDelay(delay, withTiming(1, { duration: 480, easing: Easing.out(Easing.cubic) }));
    return () => cancelAnimation(enter);
    // Entrance runs once per mount (and when Reduce Motion flips), not on delay changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);

  useEffect(() => {
    if (!attention || reduce) {
      cancelAnimation(glow);
      glow.value = 0.5;
      return;
    }
    const half = { duration: 1200, easing: Easing.inOut(Easing.sin) };
    glow.value = 0.2;
    glow.value = withRepeat(withSequence(withTiming(0.8, half), withTiming(0.2, half)), -1, false);
    return () => cancelAnimation(glow);
  }, [attention, reduce, glow]);

  const enterStyle = useAnimatedStyle(() => ({
    opacity: enter.value,
    transform: [{ translateY: (1 - enter.value) * 10 }],
  }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));

  const bracket = attention ? color.attention : color.ring;
  const hasHeader = title !== undefined || right !== undefined;

  return (
    <Animated.View
      style={[styles.panel, attention && styles.attention, style, enterStyle]}
    >
      {attention && (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.glow, glowStyle]}
        />
      )}
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill}
      >
        <View style={[styles.bracket, styles.tl, { borderColor: bracket }]} />
        <View style={[styles.bracket, styles.tr, { borderColor: bracket }]} />
        <View style={[styles.bracket, styles.bl, { borderColor: bracket }]} />
        <View style={[styles.bracket, styles.br, { borderColor: bracket }]} />
      </View>
      {hasHeader && (
        <View style={styles.header}>
          <View style={styles.titleRow}>
            {title !== undefined && <View style={[styles.tick, { backgroundColor: bracket }]} />}
            {title !== undefined && (
              <View accessible accessibilityRole="header" accessibilityLabel={title}>
                <SectionLabel style={attention ? { color: color.attention } : undefined}>{title}</SectionLabel>
              </View>
            )}
          </View>
          {right}
        </View>
      )}
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: color.panel,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: CORNER,
    padding: space.lg,
  },
  attention: {
    backgroundColor: color.attentionFill,
    borderColor: color.attentionLine,
  },
  glow: {
    position: "absolute",
    top: -1,
    left: -1,
    right: -1,
    bottom: -1,
    borderRadius: CORNER,
    borderWidth: 1,
    borderColor: color.attention,
    boxShadow: "0 0 14px rgba(196, 181, 253, 0.45)",
  },
  bracket: { position: "absolute", width: BRACKET, height: BRACKET },
  tl: { top: -1, left: -1, borderTopWidth: 1.5, borderLeftWidth: 1.5, borderTopLeftRadius: CORNER },
  tr: { top: -1, right: -1, borderTopWidth: 1.5, borderRightWidth: 1.5, borderTopRightRadius: CORNER },
  bl: { bottom: -1, left: -1, borderBottomWidth: 1.5, borderLeftWidth: 1.5, borderBottomLeftRadius: CORNER },
  br: { bottom: -1, right: -1, borderBottomWidth: 1.5, borderRightWidth: 1.5, borderBottomRightRadius: CORNER },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: space.md,
    gap: space.sm,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space.sm, flexShrink: 1 },
  tick: { width: 6, height: 2 },
});
