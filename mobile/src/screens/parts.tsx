// Small building blocks shared by the data screens.
import { useCallback, useState, type ReactNode } from "react";
import { Platform, RefreshControl, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import * as Haptics from "expo-haptics";
import type { SessionItem } from "../api/types";
import { stagger } from "../hud";
import { formatAgo, formatDuration, formatModel, formatTokens } from "../lib/format";
import { color, font, space } from "../theme/tokens";

export type Refresh = () => Promise<void>;

/** Entrance delay for the `i`-th panel on a page (60 ms steps). */
export const enter = (i: number) => stagger(i, 60);

/** Pull-to-refresh state: a light haptic, then `refresh()`. */
export function usePullRefresh(refresh: Refresh) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);
  return { refreshing, onRefresh };
}

export function refreshControl(refreshing: boolean, onRefresh: () => void) {
  return <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.accent} colors={[color.accent]} />;
}

/** Scrolling page with pull-to-refresh and the standard padding and panel gap. */
export function Page({ refresh, children }: { refresh: Refresh; children: ReactNode }) {
  const { refreshing, onRefresh } = usePullRefresh(refresh);
  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={styles.content}
      refreshControl={refreshControl(refreshing, onRefresh)}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

export function ProviderDot({ provider }: { provider: "claude" | "codex" }) {
  const tint = provider === "claude" ? color.claude : color.codex;
  return <View style={[styles.dot, { backgroundColor: tint, boxShadow: `0 0 6px ${tint}99` }]} />;
}

export const providerName = (p: "claude" | "codex") => (p === "claude" ? "Claude" : "Codex");

/** Number over a small caption. */
export function Stat({ value, label, style, big }: { value: ReactNode; label: string; style?: StyleProp<ViewStyle>; big?: boolean }) {
  return (
    <View style={[styles.stat, style]}>
      {typeof value === "string" ? <Text style={[styles.value, big && styles.big]} numberOfLines={1}>{value}</Text> : value}
      <Text style={styles.caption}>{label}</Text>
    </View>
  );
}

/** One row of a two-column list: label left, value right. */
export function Row({ label, value, strong, right }: { label: string; value: string; strong?: boolean; right?: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, strong && styles.strong]}>{label}</Text>
      <View style={styles.rowRight}>
        <Text style={[styles.rowValue, strong && styles.strong]}>{value}</Text>
        {right}
      </View>
    </View>
  );
}

/** Legend swatch with a label. */
export function Key({ tint, label }: { tint: string; label: string }) {
  return (
    <View style={styles.key}>
      <View style={[styles.swatch, { backgroundColor: tint }]} />
      <Text style={styles.keyText}>{label}</Text>
    </View>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

/** "3:40 PM" in local time. */
export function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** "2 PM" for an hour of the day. */
export function hourName(h: number): string {
  const n = ((h % 24) + 24) % 24;
  return `${n % 12 === 0 ? 12 : n % 12} ${n < 12 ? "AM" : "PM"}`;
}

/** Start of the local day containing `now`. */
export function dayStart(now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** One session: provider dot, project, model, then duration, messages and tokens. */
export function SessionRow({ item, now, showAge }: { item: SessionItem; now: number; showAge?: boolean }) {
  return (
    <View style={styles.session}>
      <ProviderDot provider={item.provider} />
      <View style={styles.sessionMain}>
        <Text style={styles.sessionProject} numberOfLines={1}>{item.project}</Text>
        <Text style={styles.sessionMeta} numberOfLines={1}>
          {formatModel(item.model)}
          {showAge ? ` · ${formatAgo(item.lastMessageAt, now)}` : ""}
        </Text>
      </View>
      <View style={styles.sessionNums}>
        <Text style={styles.sessionTokens}>{formatTokens(item.tokens)}</Text>
        <Text style={styles.sessionMeta} numberOfLines={1}>
          {formatDuration(item.activeTimeMs)} · {item.messageCount} msg
        </Text>
      </View>
    </View>
  );
}

export const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  dot: { width: 8, height: 8, borderRadius: 4 },
  stat: { gap: 2 },
  value: { fontFamily: font.monoBold, fontSize: 18, color: color.textStrong, fontVariant: ["tabular-nums"] },
  big: { fontSize: 34, color: color.accentBright, letterSpacing: -1 },
  caption: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1, color: color.muted, textTransform: "uppercase" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 6, gap: space.sm },
  rowLabel: { fontFamily: font.body, fontSize: 14, color: color.text },
  rowRight: { flexDirection: "row", alignItems: "center", gap: space.sm },
  rowValue: { fontFamily: font.mono, fontSize: 14, color: color.text, fontVariant: ["tabular-nums"] },
  strong: { fontFamily: font.monoBold, color: color.textStrong },
  key: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  keyText: { fontFamily: font.mono, fontSize: 11, color: color.muted },
  session: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.lineSoft },
  sessionMain: { flex: 1, gap: 2 },
  sessionProject: { fontFamily: font.bodyMedium, fontSize: 14, color: color.text },
  sessionMeta: { fontFamily: font.mono, fontSize: 11, color: color.muted },
  sessionNums: { alignItems: "flex-end", gap: 2 },
  sessionTokens: { fontFamily: font.monoBold, fontSize: 14, color: color.textStrong, fontVariant: ["tabular-nums"] },
  muted: { fontFamily: font.body, fontSize: 13, lineHeight: 19, color: color.muted },
});
