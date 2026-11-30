import { StyleSheet, Text, View } from "react-native";
import type { MobileSummary } from "../api/types";
import { HudPanel, StackedBars } from "../hud";
import { formatTokens } from "../lib/format";
import { color, font, space } from "../theme/tokens";
import { dayStart, enter, hourName, Key, Muted, Page, SessionRow, type Refresh } from "./parts";

const AXIS = [
  { hour: 0, label: "12a" },
  { hour: 6, label: "6a" },
  { hour: 12, label: "12p" },
  { hour: 18, label: "6p" },
];

type Props = { summary: MobileSummary; refresh: Refresh };

export function TodayPage({ summary: s, refresh }: Props) {
  const now = Date.now();
  const bars = s.hourly.map((h) => ({ a: h.claude, b: h.codex }));
  const totals = s.hourly.map((h) => h.claude + h.codex);
  const peak = Math.max(0, ...totals);
  const peakHour = peak > 0 ? s.hourly[totals.indexOf(peak)].hour : null;
  const label = peakHour === null ? "Tokens by hour, no activity yet" : `Tokens by hour, peak ${hourName(peakHour)}`;
  const start = dayStart(now);
  const sessions = s.sessions.filter((x) => x.lastMessageAt >= start).slice(0, 10);

  return (
    <Page refresh={refresh}>
      <HudPanel
        title="Tokens by hour"
        right={peakHour !== null ? <Text style={styles.peak}>PEAK {hourName(peakHour)}</Text> : undefined}
        delay={enter(0)}
      >
        <StackedBars data={bars} colorA={color.claude} colorB={color.codex} height={120} accessibilityLabel={label} />
        <View style={styles.axis} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {AXIS.map((t) => (
            <Text key={t.hour} style={[styles.tick, { left: `${(t.hour / 24) * 100}%` }]}>
              {t.label}
            </Text>
          ))}
        </View>
        <View style={styles.keys}>
          <Key tint={color.claude} label={`Claude ${formatTokens(s.today.claude.tokens)}`} />
          <Key tint={color.codex} label={`Codex ${formatTokens(s.today.codex.tokens)}`} />
        </View>
      </HudPanel>

      <HudPanel title="Sessions today" right={<Text style={styles.peak}>{s.today.all.sessions}</Text>} delay={enter(1)}>
        {sessions.length === 0 ? (
          <Muted>No sessions yet today.</Muted>
        ) : (
          sessions.map((x) => <SessionRow key={x.sessionId} item={x} now={now} />)
        )}
      </HudPanel>
    </Page>
  );
}

const styles = StyleSheet.create({
  peak: { fontFamily: font.mono, fontSize: 11, color: color.accentBright, letterSpacing: 1 },
  axis: { height: 16, marginTop: 4 },
  tick: { position: "absolute", top: 0, fontFamily: font.mono, fontSize: 10, color: color.muted },
  keys: { flexDirection: "row", gap: space.lg, marginTop: space.sm },
});
