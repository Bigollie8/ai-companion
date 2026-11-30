import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line } from "react-native-svg";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { arc, tickAngles } from "../lib/dial";
import { color, font } from "../theme/tokens";
import { CountUp } from "./CountUp";
import { useMotion } from "./useMotion";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type Props = {
  /** 0-100, or null when there is no reading. */
  percent: number | null;
  color: string;
  size: number;
  label: string;
  sub?: string;
  /** Tiny caption above the number, e.g. "5H" or "WEEK". */
  tag?: string;
  delay?: number;
};

const TICKS = tickAngles(36);
const SWEEP_MS = 1100;
const TURN_MS = 40_000;

const formatPercent = (n: number) => `${Math.round(n)}%`;

/**
 * Allowance dial: a slowly turning 36-tick ring, a track, and a progress arc that sweeps
 * from 0 with a soft glow. The centre counts up to the percent.
 */
export function HudDial({ percent, color: tint, size, label, sub, tag, delay = 0 }: Props) {
  const { reduce } = useMotion();
  const has = percent !== null && Number.isFinite(percent);
  const value = has ? Math.min(100, Math.max(0, percent as number)) : 0;

  const c = size / 2;
  const tickOuter = c - 1;
  const tickInner = tickOuter - size * 0.035;
  const stroke = Math.max(3, size * 0.05);
  const r = tickInner - size * 0.05 - stroke / 2;
  const { circumference } = arc(0, r);

  const progress = useSharedValue(reduce ? value : 0);
  const spin = useSharedValue(0);
  const entered = useRef(false);

  useEffect(() => {
    if (reduce) {
      cancelAnimation(progress);
      progress.value = value;
      return;
    }
    // Only the entrance waits for `delay`; later readings sweep straight from where the arc is.
    const wait = entered.current ? 0 : delay;
    entered.current = true;
    progress.value = withDelay(wait, withTiming(value, { duration: SWEEP_MS, easing: Easing.out(Easing.cubic) }));
    return () => cancelAnimation(progress);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- delay only shapes the entrance
  }, [value, reduce, progress]);

  useEffect(() => {
    cancelAnimation(spin);
    spin.value = 0;
    if (reduce) return;
    spin.value = withRepeat(withTiming(360, { duration: TURN_MS, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(spin);
  }, [reduce, spin]);

  const arcProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progress.value / 100),
  }));
  const glowProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progress.value / 100),
  }));
  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));

  const reading = has ? `${label} ${Math.round(value)} percent used` : `${label} no data`;
  const a11y = sub ? `${reading}, ${sub.replace(/\s*\n\s*/g, ", ")}` : reading;
  const numberSize = Math.round(size * 0.2);

  return (
    <View style={styles.root} accessible accessibilityRole="image" accessibilityLabel={a11y}>
      <View style={{ width: size, height: size }}>
        <Animated.View
          style={[StyleSheet.absoluteFill, spinStyle]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Svg width={size} height={size}>
            {TICKS.map((deg, i) => {
              const major = i % 9 === 0;
              const rad = (deg * Math.PI) / 180;
              const inner = major ? tickInner - size * 0.02 : tickInner;
              return (
                <Line
                  key={deg}
                  x1={c + Math.sin(rad) * inner}
                  y1={c - Math.cos(rad) * inner}
                  x2={c + Math.sin(rad) * tickOuter}
                  y2={c - Math.cos(rad) * tickOuter}
                  stroke={major ? tint : color.ring}
                  strokeOpacity={major ? 0.9 : 0.55}
                  strokeWidth={major ? 1.5 : 1}
                />
              );
            })}
          </Svg>
        </Animated.View>
        {/* Drawn rotated -90deg so arcs start at 12 o'clock (rings are symmetric, so only the arc notices). */}
        <View
          style={[StyleSheet.absoluteFill, styles.fromTop]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Svg width={size} height={size}>
            <Circle cx={c} cy={c} r={r + stroke / 2 + 3} stroke={color.lineSoft} strokeWidth={1} fill="none" />
            <Circle cx={c} cy={c} r={r} stroke={color.track} strokeWidth={stroke} fill="none" />
            {has && (
              <AnimatedCircle
                cx={c}
                cy={c}
                r={r}
                stroke={tint}
                strokeOpacity={0.25}
                strokeWidth={stroke + 6}
                strokeDasharray={`${circumference} ${circumference}`}
                fill="none"
                animatedProps={glowProps}
              />
            )}
            {has && (
              <AnimatedCircle
                cx={c}
                cy={c}
                r={r}
                stroke={tint}
                strokeWidth={stroke}
                strokeDasharray={`${circumference} ${circumference}`}
                fill="none"
                animatedProps={arcProps}
              />
            )}
            <Circle cx={c} cy={c} r={r - stroke / 2 - 4} stroke={color.lineSoft} strokeWidth={1} fill="none" />
          </Svg>
        </View>
        <View style={styles.centre} pointerEvents="none">
          {tag !== undefined && <Text style={styles.tag}>{tag.toUpperCase()}</Text>}
          {has ? (
            <CountUp
              value={value}
              format={formatPercent}
              delay={delay}
              style={[styles.number, { fontSize: numberSize, color: color.textStrong }]}
            />
          ) : (
            <Text style={[styles.number, { fontSize: numberSize, color: color.muted }]}>—</Text>
          )}
        </View>
      </View>
      <Text style={[styles.label, { color: tint }]}>{label.toUpperCase()}</Text>
      {sub !== undefined && <Text style={styles.sub}>{sub}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center" },
  fromTop: { transform: [{ rotate: "-90deg" }] },
  centre: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  tag: { fontFamily: font.mono, fontSize: 9, letterSpacing: 1.4, color: color.muted, marginBottom: 2 },
  number: { fontFamily: font.monoBold, letterSpacing: -0.5 },
  label: { fontFamily: font.mono, fontSize: 11, letterSpacing: 1.4, marginTop: 8 },
  sub: { fontFamily: font.body, fontSize: 12, lineHeight: 16, color: color.muted, marginTop: 2, textAlign: "center" },
});
