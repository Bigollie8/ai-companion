// Dev-only gallery of the HUD kit with sample values, for visual checks (open /dev-hud).
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { Backdrop, CountUp, Heatmap, HudDial, HudPanel, LiveDot, SectionLabel, SplitBar, StackedBars, stagger } from "../hud";
import { formatTokens } from "../lib/format";
import { color, font, space } from "../theme/tokens";

const heat = Array.from({ length: 126 }, (_, i) => (i % 11 === 0 ? 0 : Math.round(Math.abs(Math.sin(i * 1.7)) * 40)));
const days = ["M", "T", "W", "T", "F", "S", "S"];
const bars = days.map((label, i) => ({ label, a: 20 + ((i * 37) % 50), b: 10 + ((i * 23) % 30) }));

export default function DevHud() {
  const [tokens, setTokens] = useState(1_284_000);
  if (!__DEV__) return <Redirect href="/" />;
  return (
    <Backdrop>
      <ScrollView contentContainerStyle={styles.content}>
        <HudPanel title="Allowance" right={<LiveDot state="live" />} delay={stagger(0)}>
          <View style={styles.dials}>
            <HudDial percent={62} color={color.claude} size={140} label="Claude" sub="resets in 3h 12m" tag="5h" delay={stagger(0)} />
            <HudDial percent={null} color={color.codex} size={140} label="Codex" sub="no data" tag="week" delay={stagger(1)} />
          </View>
        </HudPanel>
        <HudPanel title="Needs you" tone="attention" right={<LiveDot state="stale" />} delay={stagger(1)}>
          <Text style={styles.body}>A Claude chat is waiting for plan approval.</Text>
        </HudPanel>
        <HudPanel
          title="Tokens today"
          right={
            <Pressable onPress={() => setTokens((t) => t + 250_000)}>
              <SectionLabel>+250K</SectionLabel>
            </Pressable>
          }
          delay={stagger(2)}
        >
          <CountUp value={tokens} format={formatTokens} style={styles.big} />
          <View style={{ height: space.md }} />
          <SplitBar parts={[{ value: 70, color: color.claude }, { value: 30, color: color.codex }]} height={6} />
        </HudPanel>
        <HudPanel title="This week" right={<LiveDot state="off" />} delay={stagger(3)}>
          <StackedBars data={bars} colorA={color.claude} colorB={color.codex} height={90} />
        </HudPanel>
        <HudPanel title="Activity" delay={stagger(4)}>
          <Heatmap values={heat} columns={18} cellSize={13} />
        </HudPanel>
      </ScrollView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, paddingTop: space.xxl * 2, gap: space.lg },
  dials: { flexDirection: "row", justifyContent: "space-around" },
  body: { fontFamily: font.body, fontSize: 14, color: color.text },
  big: { fontFamily: font.monoBold, fontSize: 32, color: color.textStrong },
});
