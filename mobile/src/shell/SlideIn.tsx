import { useEffect, type ReactNode } from "react";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useMotion } from "../hud";

/** Slides content 24 pt along the fold while fading in. Remount with a new key to replay; none with Reduce Motion. */
export function SlideIn({ children }: { children: ReactNode }) {
  const { reduce } = useMotion();
  const t = useSharedValue(reduce ? 1 : 0);

  useEffect(() => {
    if (reduce) {
      cancelAnimation(t);
      t.value = 1;
      return;
    }
    t.value = 0;
    t.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
    return () => cancelAnimation(t);
  }, [reduce, t]);

  const style = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ translateX: (1 - t.value) * 24 }] }));
  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
}
