import { useEffect, useRef, useState } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import { useMotion } from "./useMotion";

const DURATION = 700;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

type Props = {
  value: number;
  format?: (n: number) => string;
  style?: StyleProp<TextStyle>;
  /** Wait this long (ms) before counting; matches a parent's entrance delay. */
  delay?: number;
};

/**
 * Number that counts from its previous value to `value` over 700 ms (from 0 on mount).
 * JS-driven so the text itself updates; tabular figures keep the width steady while it runs.
 * Jumps straight to the value when Reduce Motion is on.
 */
export function CountUp({ value, format = (n) => String(Math.round(n)), style, delay = 0 }: Props) {
  const { reduce } = useMotion();
  const shown = useRef(reduce ? value : 0);
  const [, render] = useState(0);
  const firstRun = useRef(true);

  useEffect(() => {
    const set = (n: number) => {
      shown.current = n;
      render((x) => x + 1);
    };
    if (reduce || !Number.isFinite(value)) {
      firstRun.current = false;
      set(value);
      return;
    }
    const from = shown.current;
    if (from === value) return;
    let frame = 0;
    let start = -1;
    const step = () => {
      const t = now();
      if (start < 0) start = t;
      const p = Math.min(1, (t - start) / DURATION);
      set(from + (value - from) * easeOutCubic(p));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    // Only the entrance waits for `delay`; later value changes count immediately.
    const wait = firstRun.current ? delay : 0;
    firstRun.current = false;
    const timer = setTimeout(() => {
      frame = requestAnimationFrame(step);
    }, wait);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- delay only shapes the first run
  }, [value, reduce]);

  return <Text style={[{ fontVariant: ["tabular-nums"] }, style]}>{format(shown.current)}</Text>;
}
