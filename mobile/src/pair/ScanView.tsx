import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useMotion } from "../hud";
import { color, font, radius, space } from "../theme/tokens";

type Props = {
  /** Called with the raw QR text; resolves to an error message or null when pairing worked. */
  onScan(data: string): Promise<string | null>;
};

/** A rejected code is ignored this long, so the camera repeating it does not loop; then it may be retried. */
export const REJECT_MS = 4000;

/** True while a code that was just rejected should still be ignored. */
export function isRecentlyRejected(last: { data: string; at: number } | null, data: string, now: number): boolean {
  return !!last && last.data === data && now - last.at < REJECT_MS;
}
const SIZE = 240;
const ARM = 34;

function Reticle({ busy }: { busy: boolean }) {
  const { reduce } = useMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (reduce) {
      cancelAnimation(pulse);
      pulse.value = 1;
      return;
    }
    const ease = Easing.inOut(Easing.quad);
    pulse.value = withRepeat(
      withSequence(withTiming(0.94, { duration: 900, easing: ease }), withTiming(1, { duration: 900, easing: ease })),
      -1,
    );
    return () => cancelAnimation(pulse);
  }, [reduce, pulse]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }], opacity: busy ? 0.5 : 1 }));
  return (
    <Animated.View pointerEvents="none" style={[styles.reticle, style]}>
      <View style={[styles.corner, styles.tl]} />
      <View style={[styles.corner, styles.tr]} />
      <View style={[styles.corner, styles.bl]} />
      <View style={[styles.corner, styles.br]} />
    </Animated.View>
  );
}

export function ScanView({ onScan }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const alive = useRef(true);
  const rejected = useRef<{ data: string; at: number } | null>(null);
  const unlockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (unlockTimer.current) clearTimeout(unlockTimer.current);
    };
  }, []);

  const handle = async (data: string) => {
    // The camera keeps firing for the same code; ignore a code we already rejected.
    const last = rejected.current;
    if (locked.current || isRecentlyRejected(last, data, Date.now())) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    let msg: string | null;
    try {
      msg = await onScan(data);
    } catch {
      msg = "Something went wrong. Try again.";
    }
    if (!alive.current || msg === null) return;
    rejected.current = { data, at: Date.now() };
    setBusy(false);
    setError(msg);
    // Let the message be read before the next scan can start.
    unlockTimer.current = setTimeout(() => {
      locked.current = false;
    }, 1500);
  };

  if (!permission) return <View style={styles.box} />;
  if (!permission.granted) {
    return (
      <View style={[styles.box, styles.center]}>
        <Text style={styles.note}>
          {permission.canAskAgain
            ? "Camera access lets you scan the code on your PC."
            : "Camera access is off. Turn it on in Settings, or enter the code instead."}
        </Text>
        {permission.canAskAgain ? (
          <Pressable accessibilityRole="button" onPress={() => void requestPermission()} style={styles.button}>
            <Text style={styles.buttonText}>Allow camera</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  return (
    <View>
      <View style={styles.box}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={({ data }) => void handle(data)}
        />
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Reticle busy={busy} />
        </View>
      </View>
      <Text style={[styles.hint, error ? styles.error : null]} accessibilityLiveRegion="polite">
        {error ?? (busy ? "Connecting…" : "Point the camera at the code in AI Companion on your PC.")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    height: 320,
    borderRadius: radius.card,
    overflow: "hidden",
    backgroundColor: color.pane,
    borderWidth: 1,
    borderColor: color.line,
  },
  center: { alignItems: "center", justifyContent: "center", padding: space.xl, gap: space.lg },
  reticle: { width: SIZE, height: SIZE },
  corner: { position: "absolute", width: ARM, height: ARM, borderColor: color.accent },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 10 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 10 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 10 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 10 },
  note: { fontFamily: font.body, fontSize: 14, color: color.muted, textAlign: "center" },
  hint: { fontFamily: font.body, fontSize: 13, color: color.muted, textAlign: "center", marginTop: space.md },
  error: { color: color.claude },
  button: {
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
    borderRadius: radius.pill,
    backgroundColor: color.accentSoft,
    borderWidth: 1,
    borderColor: color.ring,
  },
  buttonText: { fontFamily: font.bodySemi, fontSize: 14, color: color.accentBright },
});
