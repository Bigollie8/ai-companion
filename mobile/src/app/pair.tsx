import { useCallback, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { SafeAreaView } from "react-native-safe-area-context";
import { fetchSummary } from "../api/client";
import { PairError, pairWithCode, parsePairUrl } from "../api/pairing";
import type { Pairing } from "../api/types";
import { Backdrop } from "../hud";
import { CodeView } from "../pair/CodeView";
import { ScanView } from "../pair/ScanView";
import { useConnection } from "../state/ConnectionProvider";
import { color, font, radius, space } from "../theme/tokens";

const MSG = {
  badCode: "That code didn't work. Check it hasn't expired.",
  locked: "Too many tries. Wait 10 minutes.",
  unreachable: "Can't reach that PC. Is phone access on, and are you on the same network or Tailscale?",
  notOurs: "That isn't an AI Companion pairing code.",
  rejected: "This PC reset its pairing. Pair again.",
  webScan: "Scanning works in the iPhone app. Enter the code instead.",
} as const;

type Tab = "scan" | "code";

export default function Pair() {
  const router = useRouter();
  const { conn, pair } = useConnection();
  const web = Platform.OS === "web";
  const [tab, setTab] = useState<Tab>(web ? "code" : "scan");

  /** Proves the pairing works, then saves it and moves on. Returns an error message, or null on success. */
  const complete = useCallback(
    async (p: Pairing): Promise<string | null> => {
      const r = await fetchSummary(p, { prefer: p.lan ? "lan" : "tailscale" });
      if (r.kind === "unauthorized") return MSG.badCode;
      if (r.kind === "unreachable") return MSG.unreachable;
      if (!web) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await pair(p);
      router.replace("/home");
      return null;
    },
    [pair, router, web],
  );

  const onScan = useCallback(
    async (data: string) => {
      const p = parsePairUrl(data);
      return p ? complete(p) : MSG.notOurs;
    },
    [complete],
  );

  const onCode = useCallback(
    async (host: string, port: number, code: string) => {
      try {
        return await complete(await pairWithCode(host, port, code));
      } catch (e) {
        if (e instanceof PairError) return e.code === "bad-code" ? MSG.badCode : e.code === "locked" ? MSG.locked : MSG.unreachable;
        return MSG.unreachable;
      }
    },
    [complete],
  );

  return (
    <View style={styles.root}>
      <Backdrop />
      <SafeAreaView style={styles.root}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title} accessibilityRole="header">
            Connect to your PC
          </Text>
          {conn.status === "rejected" ? <Text style={styles.rejected}>{MSG.rejected}</Text> : null}

          <View style={styles.segments} accessibilityRole="tablist">
            {(["scan", "code"] as const).map((t) => (
              <Pressable
                key={t}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === t }}
                onPress={() => setTab(t)}
                style={[styles.segment, tab === t && styles.segmentOn]}
              >
                <Text style={[styles.segmentText, tab === t && styles.segmentTextOn]}>{t === "scan" ? "Scan QR" : "Enter code"}</Text>
              </Pressable>
            ))}
          </View>

          {tab === "scan" ? (
            web ? (
              <Text style={styles.note}>{MSG.webScan}</Text>
            ) : (
              <ScanView onScan={onScan} />
            )
          ) : (
            <CodeView onSubmit={onCode} />
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ground },
  content: { padding: space.xl, gap: space.xl },
  title: { fontFamily: font.headingBold, fontSize: 28, color: color.textStrong },
  rejected: { fontFamily: font.bodyMedium, fontSize: 14, color: color.attention },
  note: { fontFamily: font.body, fontSize: 14, color: color.muted },
  segments: {
    flexDirection: "row",
    padding: 4,
    borderRadius: radius.pill,
    backgroundColor: color.panel,
    borderWidth: 1,
    borderColor: color.line,
  },
  segment: { flex: 1, alignItems: "center", paddingVertical: space.md, borderRadius: radius.pill },
  segmentOn: { backgroundColor: color.accentSoft },
  segmentText: { fontFamily: font.bodySemi, fontSize: 14, color: color.muted },
  segmentTextOn: { color: color.accentBright },
});
