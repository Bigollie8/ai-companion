import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

// Last known system setting, so components mounted later start in the right mode
// instead of flashing one animated frame before the async query resolves.
let lastKnown = false;

/** iOS Reduce Motion (prefers-reduced-motion on web). With `reduce` on: no loops, no count-ups, no entrances. */
export function useMotion(): { reduce: boolean } {
  const [reduce, setReduce] = useState(lastKnown);

  useEffect(() => {
    let alive = true;
    const apply = (on: boolean) => {
      lastKnown = on;
      if (alive) setReduce(on);
    };
    AccessibilityInfo.isReduceMotionEnabled().then(apply, () => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", apply);
    return () => {
      alive = false;
      sub?.remove();
    };
  }, []);

  return { reduce };
}

/** Entrance delay for the `index`-th item of a staggered group (ms). Pass to `HudPanel delay` / `HudDial delay`. */
export function stagger(index: number, step = 70, base = 0): number {
  return base + Math.max(0, index) * step;
}
