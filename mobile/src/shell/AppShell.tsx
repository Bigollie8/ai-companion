import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { useFold } from "../dual/useFold";
import { Backdrop, LiveDot } from "../hud";
import { formatAgo, formatDuration } from "../lib/format";
import { useConnection } from "../state/ConnectionProvider";
import { color, font, space } from "../theme/tokens";
import { PageTabs } from "./PageTabs";
import { SlideIn } from "./SlideIn";
import { TabBar } from "./TabBar";
import type { Tab } from "./tabs";

export type { Tab } from "./tabs";
export type Place = "cover" | "left" | "right";

type Props = {
  render: (tab: Tab, place: Place) => ReactNode;
  onSettings?: () => void;
};

function statusText(status: string, lastOkAt: number | null, staleFor: number | null): string {
  if (status === "live") return lastOkAt ? `Synced ${formatAgo(lastOkAt, Date.now())}` : "Synced";
  if (status === "stale") return staleFor !== null ? `Offline · last data ${formatDuration(staleFor)} ago` : "Offline";
  if (status === "rejected") return "Pairing rejected";
  return status === "unpaired" ? "Not paired" : "Connecting…";
}

function Header({ onSettings }: { onSettings?: () => void }) {
  const { conn, pairing, staleForMs } = useConnection();
  const dot = conn.status === "live" ? "live" : conn.status === "stale" ? "stale" : "off";
  const name = conn.summary?.pcName ?? pairing?.pcName ?? "AI Companion";
  return (
    <View style={styles.header}>
      <View style={styles.headerText}>
        <Text style={styles.pc} numberOfLines={1}>{name}</Text>
        <View style={styles.status}>
          <LiveDot state={dot} />
          <Text style={styles.statusText} numberOfLines={1}>{statusText(conn.status, conn.lastOkAt, staleForMs)}</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={onSettings} hitSlop={8} style={styles.gear}>
        <Svg width={22} height={22} viewBox="0 0 24 24">
          <Circle cx={12} cy={12} r={3} stroke={color.muted} strokeWidth={1.8} fill="none" />
          <Path
            d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"
            stroke={color.muted}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </Svg>
      </Pressable>
    </View>
  );
}

/** Folded: one screen + bottom tabs. Open: book with Now on the left and tabbed pages on the right. */
export function AppShell({ render, onSettings }: Props) {
  const { dual, hinge } = useFold();
  const [tab, setTab] = useState<Tab>("now");
  const [pageTab, setPageTab] = useState<Tab>("today");

  if (!dual) {
    return (
      <View style={styles.root}>
        <Backdrop style={StyleSheet.absoluteFill} />
        <SafeAreaView style={styles.fill} edges={["top", "bottom"]}>
          <Header onSettings={onSettings} />
          <SlideIn key={tab}>{render(tab, "cover")}</SlideIn>
          <TabBar tab={tab} onChange={setTab} />
        </SafeAreaView>
      </View>
    );
  }

  const creaseWidth = Math.max(hinge?.width ?? 0, 2);
  return (
    <View style={styles.root}>
      <Backdrop style={StyleSheet.absoluteFill} />
      <SafeAreaView style={styles.fill} edges={["top", "bottom"]}>
        <View style={styles.book}>
          <View style={styles.page}>
            <Header onSettings={onSettings} />
            {render("now", "left")}
          </View>
          <View testID="crease" style={[styles.crease, { width: creaseWidth }]} pointerEvents="none">
            <View style={styles.creaseGlow} />
          </View>
          <View style={styles.page}>
            <PageTabs tab={pageTab} onChange={setPageTab} />
            <SlideIn key={pageTab}>{render(pageTab, "right")}</SlideIn>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.lg, paddingVertical: space.md },
  headerText: { flexShrink: 1, gap: 2 },
  pc: { fontFamily: font.heading, fontSize: 18, color: color.textStrong },
  status: { flexDirection: "row", alignItems: "center", gap: 2 },
  statusText: { fontFamily: font.mono, fontSize: 11, color: color.muted },
  gear: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  book: { flex: 1, flexDirection: "row" },
  page: { flex: 1 },
  crease: {
    backgroundColor: "#0a0815",
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: color.lineSoft,
    alignItems: "center",
  },
  creaseGlow: { flex: 1, width: 1, backgroundColor: color.accent, opacity: 0.18, boxShadow: "0 0 8px rgba(167, 139, 250, 0.5)" },
});
