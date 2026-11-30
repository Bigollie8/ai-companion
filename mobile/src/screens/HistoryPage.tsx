import { useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import type { MobileSummary, WeekMetrics } from "../api/types";
import { HEAT_COLORS, Heatmap, HudPanel } from "../hud";
import { formatCost, formatTokens } from "../lib/format";
import { color, font, space } from "../theme/tokens";
import { heatValues, weekDelta } from "./derive";
import { enter, Muted, refreshControl, SessionRow, styles as page, usePullRefresh, type Refresh } from "./parts";

const COLUMNS = 18;
const GAP = 3;

type Props = { summary: MobileSummary; refresh: Refresh };

export function HistoryPage({ summary: s, refresh }: Props) {
  const { refreshing, onRefresh } = usePullRefresh(refresh);
  const now = Date.now();
  return (
    <FlatList
      style={page.fill}
      contentContainerStyle={page.content}
      data={s.sessions}
      keyExtractor={(x) => x.sessionId}
      refreshControl={refreshControl(refreshing, onRefresh)}
      showsVerticalScrollIndicator={false}
      initialNumToRender={12}
      ListHeaderComponent={
        <View style={styles.header}>
          <Activity summary={s} />
          <WeekPanel summary={s} />
          <Text style={styles.section} accessibilityRole="header">
            RECENT SESSIONS
          </Text>
          {s.sessions.length === 0 && <Muted>No sessions yet.</Muted>}
        </View>
      }
      renderItem={({ item }) => <SessionRow item={item} now={now} showAge />}
    />
  );
}

function Activity({ summary: s }: { summary: MobileSummary }) {
  const [width, setWidth] = useState(0);
  const values = heatValues(s.daily);
  const cellSize = width > 0 ? Math.max(8, Math.min(20, Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS))) : 0;
  return (
    <HudPanel
      title="Activity · 18 weeks"
      right={s.streak > 0 ? <Text style={styles.streak}>{s.streak}-DAY STREAK</Text> : undefined}
      delay={enter(0)}
    >
      <View onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))} style={styles.heat}>
        {cellSize > 0 && <Heatmap values={values} columns={COLUMNS} cellSize={cellSize} />}
      </View>
      <View style={styles.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={styles.legendText}>Less</Text>
        {HEAT_COLORS.map((c) => (
          <View key={c} style={[styles.swatch, { backgroundColor: c }]} />
        ))}
        <Text style={styles.legendText}>More</Text>
      </View>
    </HudPanel>
  );
}

const ROWS: { label: string; pick: (w: WeekMetrics) => number; format: (n: number) => string }[] = [
  { label: "Tokens", pick: (w) => w.tokens, format: formatTokens },
  { label: "Sessions", pick: (w) => w.sessions, format: (n) => String(Math.round(n)) },
  { label: "API est.", pick: (w) => w.cost, format: formatCost },
];

function WeekPanel({ summary: s }: { summary: MobileSummary }) {
  const w = s.weekComparison;
  return (
    <HudPanel title="This week vs last" delay={enter(1)}>
      {!w ? (
        <Muted>Not enough history yet.</Muted>
      ) : (
        <View>
          <View style={styles.weekHead}>
            <Text style={[styles.weekCell, styles.weekLabel]} />
            <Text style={styles.weekCell}>THIS</Text>
            <Text style={styles.weekCell}>LAST</Text>
            <Text style={styles.weekCell}>CHANGE</Text>
          </View>
          {ROWS.map((r) => {
            const delta = weekDelta(r.pick(w.thisWeek), r.pick(w.lastWeek));
            const tone = delta.startsWith("+") && delta !== "+0%" ? styles.up : delta.startsWith("−") ? styles.down : null;
            return (
              <View
                key={r.label}
                style={styles.weekRow}
                accessible
                accessibilityLabel={`${r.label}: this week ${r.format(r.pick(w.thisWeek))}, last week ${r.format(r.pick(w.lastWeek))}, change ${delta.replace("−", "minus ")}`}
              >
                <Text style={[styles.weekValue, styles.weekLabel]}>{r.label}</Text>
                <Text style={[styles.weekValue, styles.strong]}>{r.format(r.pick(w.thisWeek))}</Text>
                <Text style={styles.weekValue}>{r.format(r.pick(w.lastWeek))}</Text>
                <Text style={[styles.weekValue, styles.delta, tone]}>{delta}</Text>
              </View>
            );
          })}
        </View>
      )}
    </HudPanel>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.md, marginBottom: space.xs },
  streak: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1, color: color.accentBright },
  heat: { alignItems: "center", minHeight: 8 },
  legend: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 4, marginTop: space.md },
  legendText: { fontFamily: font.mono, fontSize: 10, color: color.muted, marginHorizontal: 2 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  weekHead: { flexDirection: "row", paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: color.lineSoft },
  weekCell: { flex: 1, textAlign: "right", fontFamily: font.mono, fontSize: 10, letterSpacing: 1, color: color.muted },
  weekLabel: { flex: 1.2, textAlign: "left" },
  weekRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  weekValue: { flex: 1, textAlign: "right", fontFamily: font.mono, fontSize: 13, color: color.text, fontVariant: ["tabular-nums"] },
  strong: { fontFamily: font.monoBold, color: color.textStrong },
  delta: { fontFamily: font.monoBold },
  up: { color: color.accentBright },
  down: { color: color.muted },
  section: { fontFamily: font.mono, fontSize: 11, letterSpacing: 1.4, color: color.muted, marginTop: space.sm },
});
