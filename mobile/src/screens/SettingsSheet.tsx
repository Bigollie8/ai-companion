import { useEffect, useState } from "react";
import { Alert, Linking, Modal, Platform, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { HudPanel, LiveDot } from "../hud";
import { formatAgo } from "../lib/format";
import { disablePush, enablePush, getPushStatus, type PushStatus } from "../push/register";
import { useConnection } from "../state/ConnectionProvider";
import { color, font, space } from "../theme/tokens";
import { Row } from "./parts";

type Props = { visible: boolean; onClose: () => void };

function confirmUnpair(pcName: string): Promise<boolean> {
  const message = `This phone will stop showing data from ${pcName}. You can pair again from the desktop app.`;
  if (Platform.OS === "web") return Promise.resolve(globalThis.confirm?.(`Unpair?\n\n${message}`) ?? false);
  return new Promise((resolve) =>
    Alert.alert("Unpair this phone?", message, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: "Unpair", style: "destructive", onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
}

/** Slide-up sheet: connected PC, connection path, last sync and Unpair. */
export function SettingsSheet({ visible, onClose }: Props) {
  const router = useRouter();
  const { conn, pairing, unpair } = useConnection();
  const pcName = conn.summary?.pcName ?? pairing?.pcName ?? "your PC";
  const tailscale = conn.via === "tailscale";
  const host = (tailscale ? pairing?.tailscale : pairing?.lan) ?? pairing?.lan ?? pairing?.tailscale;
  const address = host && pairing ? `${host}:${pairing.port}` : "â€”";
  const dot = conn.status === "live" ? "live" : conn.status === "stale" ? "stale" : "off";

  const [push, setPush] = useState<PushStatus | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  useEffect(() => {
    if (visible) void getPushStatus().then(setPush);
  }, [visible]);

  const onTogglePush = async (next: boolean) => {
    if (!pairing) return;
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (next) setPush(await enablePush(pairing, conn.via ?? "lan"));
      else {
        setPush("off");
        await disablePush(pairing, conn.via);
      }
    } finally {
      setPushBusy(false);
    }
  };

  const pushLabel = {
    unsupported: "Not available here",
    denied: "Turn on in iOS Settings",
    error: "Couldn't turn on alerts. Try again later.",
    pending: "On · waiting for PC",
    on: "On",
    off: "Off",
  }[push ?? "off"];

  const onUnpair = async () => {
    if (!(await confirmUnpair(pcName))) return;
    onClose();
    await unpair();
    router.replace("/pair");
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.scrim}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close settings" onPress={onClose} />
        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.head}>
            <Text style={styles.title} accessibilityRole="header">Settings</Text>
            <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8} style={styles.done}>
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          </View>

          <HudPanel title="Connected PC" right={<LiveDot state={dot} />}>
            <Text style={styles.pc} numberOfLines={1}>{pcName}</Text>
            <Row label="Connection" value={tailscale ? "Tailscale" : "Home network"} />
            <Row label="Address" value={address} />
            <Row label="Last sync" value={conn.lastOkAt ? formatAgo(conn.lastOkAt, Date.now()) : "Not yet"} />
          </HudPanel>

          <HudPanel title="Notifications">
            <Row
              label="Alerts when a chat needs you"
              value={pushLabel}
              right={
                push === "denied" ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Open iOS Settings" hitSlop={8} onPress={() => void Linking.openSettings()}>
                    <Text style={styles.link}>Open</Text>
                  </Pressable>
                ) : (
                  <Switch
                    accessibilityLabel="Notifications"
                    value={push === "on" || push === "pending"}
                    disabled={push === null || push === "unsupported" || pushBusy}
                    onValueChange={(v) => void onTogglePush(v)}
                  />
                )
              }
            />
          </HudPanel>

          <Pressable
            accessibilityRole="button"
            accessibilityHint="Asks for confirmation"
            onPress={onUnpair}
            style={({ pressed }) => [styles.unpair, pressed && styles.pressed]}
          >
            <Text style={styles.unpairText}>Unpair</Text>
          </Pressable>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(5, 4, 12, 0.6)" },
  sheet: {
    backgroundColor: color.pane,
    borderTopWidth: 1,
    borderColor: color.ring,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    paddingHorizontal: space.lg,
    paddingBottom: space.lg,
    gap: space.lg,
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
    boxShadow: "0 -8px 32px rgba(167, 139, 250, 0.18)",
  },
  grabber: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: color.track, marginTop: space.sm },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontFamily: font.heading, fontSize: 20, color: color.textStrong },
  done: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.sm },
  doneText: { fontFamily: font.mono, fontSize: 13, letterSpacing: 1, color: color.accentBright },
  pc: { fontFamily: font.heading, fontSize: 18, color: color.textStrong, marginBottom: space.sm },
  unpair: {
    minHeight: 48,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#7a3d55",
    backgroundColor: "#24112a",
    alignItems: "center",
    justifyContent: "center",
  },
  link: { fontFamily: font.mono, fontSize: 13, letterSpacing: 1, color: color.accentBright, marginLeft: space.sm },
  pressed: { opacity: 0.7 },
  unpairText: { fontFamily: font.mono, fontSize: 14, letterSpacing: 1.2, color: "#f5b8cf" },
});
