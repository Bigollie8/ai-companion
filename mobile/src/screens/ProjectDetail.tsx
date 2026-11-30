import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { ProjectItem } from "../api/types";
import { CountUp, HudPanel, SplitBar, StackedBars } from "../hud";
import { formatAgo, formatCost, formatTokens } from "../lib/format";
import { color, font, space } from "../theme/tokens";
import { enter, Key, Page, Row, Stat, type Refresh } from "./parts";

type Props = { project: ProjectItem; refresh: Refresh; onBack?: () => void };

export function BackButton({ onPress, label = "Projects" }: { onPress: () => void; label?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Back to ${label}`} onPress={onPress} hitSlop={8} style={styles.back}>
      <Svg width={18} height={18} viewBox="0 0 24 24">
        <Path d="M15 5l-7 7 7 7" stroke={color.accentBright} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      <Text style={styles.backText}>{label.toUpperCase()}</Text>
    </Pressable>
  );
}

export function ProjectDetail({ project: p, refresh, onBack }: Props) {
  const now = Date.now();
  const total = p.claudeTokens + p.codexTokens;
  const claudePct = total > 0 ? Math.round((p.claudeTokens / total) * 100) : 0;
  const bars = p.daily14.map((v) => ({ a: v, b: 0 }));
  const peak = Math.max(0, ...p.daily14);

  return (
    <Page refresh={refresh}>
      {onBack && <BackButton onPress={onBack} />}
      <View style={styles.titleRow}>
        <Text style={styles.title} numberOfLines={2} accessibilityRole="header">{p.name}</Text>
      </View>

      <View style={styles.tiles}>
        <HudPanel style={styles.tile} delay={enter(0)}>
          <Stat label="tokens" value={<CountUp value={total} format={formatTokens} delay={enter(0)} style={styles.tileValue} />} />
        </HudPanel>
        <HudPanel style={styles.tile} delay={enter(1)}>
          <Stat label="API est." value={<CountUp value={p.cost} format={formatCost} delay={enter(1)} style={styles.tileValue} />} />
        </HudPanel>
        <HudPanel style={styles.tile} delay={enter(2)}>
          <Stat label="cache hit" value={<CountUp value={p.cacheHitPct} format={(n) => `${Math.round(n)}%`} delay={enter(2)} style={styles.tileValue} />} />
        </HudPanel>
      </View>

      <HudPanel title="Last 14 days" right={<Text style={styles.small}>PEAK {formatTokens(peak)}</Text>} delay={enter(3)}>
        <StackedBars
          data={bars}
          colorA={color.accent}
          colorB={color.accent}
          height={96}
          accessibilityLabel={`Tokens per day for 14 days, peak ${formatTokens(peak)}`}
        />
        <View style={styles.axis} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text style={styles.small}>14D AGO</Text>
          <Text style={styles.small}>TODAY</Text>
        </View>
      </HudPanel>

      <HudPanel title="Provider split" delay={enter(4)}>
        <SplitBar
          height={6}
          parts={[
            { value: p.claudeTokens, color: color.claude },
            { value: p.codexTokens, color: color.codex },
          ]}
          accessibilityLabel={total > 0 ? `Claude ${claudePct} percent, Codex ${100 - claudePct} percent` : "No tokens yet"}
        />
        <View style={styles.keys}>
          <Key tint={color.claude} label={`Claude ${formatTokens(p.claudeTokens)}`} />
          <Key tint={color.codex} label={`Codex ${formatTokens(p.codexTokens)}`} />
        </View>
        <View style={styles.rows}>
          <Row label="Sessions" value={String(p.sessions)} />
          <Row label="Last active" value={p.lastActiveAt ? formatAgo(p.lastActiveAt, now) : "—"} />
        </View>
      </HudPanel>
    </Page>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, alignSelf: "flex-start" },
  backText: { fontFamily: font.mono, fontSize: 12, letterSpacing: 1.2, color: color.accentBright },
  titleRow: { marginBottom: 2 },
  title: { fontFamily: font.headingBold, fontSize: 24, color: color.textStrong },
  tiles: { flexDirection: "row", gap: space.sm },
  tile: { flex: 1, padding: space.md },
  tileValue: { fontFamily: font.monoBold, fontSize: 18, color: color.accentBright },
  small: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1, color: color.muted },
  axis: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  keys: { flexDirection: "row", gap: space.lg, marginTop: space.sm },
  rows: { marginTop: space.md, borderTopWidth: 1, borderTopColor: color.lineSoft, paddingTop: space.xs },
});
