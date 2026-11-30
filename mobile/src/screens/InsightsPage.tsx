import { StyleSheet, Text, View } from "react-native";
import type { MobileSummary } from "../api/types";
import { HudDial, HudPanel, SplitBar } from "../hud";
import { formatCost, formatModel, formatTokens } from "../lib/format";
import { color, font, space } from "../theme/tokens";
import { contextTip } from "./derive";
import { enter, Muted, Page, Row, type Refresh } from "./parts";

// Models take their provider's hue, in lighter or deeper shades when there are several.
const SHADES = {
  claude: [color.claude, "#fdba74", "#d9661f", "#fed7aa"],
  codex: [color.codex, "#6ee7b7", "#14a37a", "#a7f3d0"],
  other: [color.accent, color.accentBright, color.ring, color.muted],
};
const family = (model: string): keyof typeof SHADES =>
  /^claude/i.test(model) ? "claude" : /^(gpt|o\d)|codex/i.test(model) ? "codex" : "other";

function modelColors(models: { model: string }[]): string[] {
  const seen = { claude: 0, codex: 0, other: 0 };
  return models.map((m) => {
    const f = family(m.model);
    const shades = SHADES[f];
    return shades[seen[f]++ % shades.length];
  });
}

type Props = { summary: MobileSummary; refresh: Refresh };

export function InsightsPage({ summary: s, refresh }: Props) {
  const ins = s.insights;
  const models = [...ins.models].filter((m) => m.tokens > 0).sort((a, b) => b.tokens - a.tokens);
  const modelTotal = models.reduce((n, m) => n + m.tokens, 0);
  const tints = modelColors(models);
  const pct = (n: number) => (modelTotal > 0 ? Math.round((n / modelTotal) * 100) : 0);
  const { input, output, cache } = ins.costSplit;
  const tip = contextTip(ins);

  return (
    <Page refresh={refresh}>
      <HudPanel title="Cache efficiency" delay={enter(0)}>
        <View style={styles.cache}>
          <HudDial percent={ins.cacheHitPct} color={color.accent} size={128} label="Cache hits" tag="hit rate" delay={enter(0)} />
          <View style={styles.cacheText}>
            <Text style={styles.saved}>{formatCost(ins.cacheSavings)}</Text>
            <Text style={styles.caption}>SAVED · LAST 30 DAYS</Text>
            <Muted>
              {Math.round(ins.cacheHitPct)}% of input was read from cache, about {formatCost(ins.cacheSavings)} less than
              sending it fresh.
            </Muted>
          </View>
        </View>
      </HudPanel>

      <HudPanel title="Model mix · 30 days" delay={enter(1)}>
        {models.length === 0 ? (
          <Muted>No model usage yet.</Muted>
        ) : (
          <>
            <SplitBar
              height={8}
              parts={models.map((m, i) => ({ value: m.tokens, color: tints[i] }))}
              accessibilityLabel={models.map((m) => `${formatModel(m.model)} ${pct(m.tokens)} percent`).join(", ")}
            />
            <View style={styles.legend}>
              {models.map((m, i) => (
                <View key={m.model} style={styles.legendRow}>
                  <View style={[styles.swatch, { backgroundColor: tints[i] }]} />
                  <Text style={styles.model} numberOfLines={1}>{formatModel(m.model)}</Text>
                  <Text style={styles.num}>{formatTokens(m.tokens)}</Text>
                  <Text style={[styles.num, styles.pct]}>{pct(m.tokens)}%</Text>
                </View>
              ))}
            </View>
          </>
        )}
      </HudPanel>

      <HudPanel title="Cost · 30 days" delay={enter(2)}>
        <Row label="Input" value={formatCost(input)} />
        <Row label="Output" value={formatCost(output)} />
        <Row label="Cache" value={formatCost(cache)} />
        <View style={styles.total}>
          <Row label="Total" value={formatCost(input + output + cache)} strong />
        </View>
        <Text style={styles.note}>Estimate at API rates; you pay a flat plan.</Text>
      </HudPanel>

      {tip && (
        <HudPanel title="Context tip" tone="attention" delay={enter(3)}>
          <Text style={styles.tip}>{tip}</Text>
        </HudPanel>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  cache: { flexDirection: "row", alignItems: "center", gap: space.lg, flexWrap: "wrap" },
  cacheText: { flex: 1, minWidth: 140, gap: 4 },
  saved: { fontFamily: font.monoBold, fontSize: 28, color: color.accentBright, letterSpacing: -0.5 },
  caption: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1, color: color.muted, marginBottom: 4 },
  legend: { marginTop: space.md, gap: 8 },
  legendRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  model: { flex: 1, fontFamily: font.body, fontSize: 14, color: color.text },
  num: { fontFamily: font.mono, fontSize: 13, color: color.text, fontVariant: ["tabular-nums"] },
  pct: { width: 44, textAlign: "right", color: color.muted },
  total: { borderTopWidth: 1, borderTopColor: color.line, marginTop: 4 },
  note: { fontFamily: font.body, fontSize: 12, color: color.muted, marginTop: space.sm },
  tip: { fontFamily: font.body, fontSize: 14, lineHeight: 20, color: color.text },
});
