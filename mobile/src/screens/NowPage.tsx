import { useState, useSyncExternalStore } from "react";
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import * as Notifications from "expo-notifications";
import type { AttentionItem, MobileSummary, UsageLimits } from "../api/types";
import { CountUp, HudDial, HudPanel, SplitBar } from "../hud";
import { formatAgo, formatCost, formatDuration, formatTokens } from "../lib/format";
import { activeLimit, describeClaudeStatus, windowLabel } from "../lib/limits";
import { color, font, space } from "../theme/tokens";
import { clock, enter, Key, Page, ProviderDot, providerName, Stat, type Refresh } from "./parts";

// Dismissed notices, kept in memory for this app session, keyed `sessionId:requestId`.
const dismissed = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
function dismiss(key: string) {
  dismissed.add(key);
  version++;
  listeners.forEach((fn) => fn());
}
const noticeKey = (a: AttentionItem) => `${a.sessionId}:${a.requestId}`;

/** Provider-only reminder text: the same wording as the PC's push notices. */
export function reminderText(a: AttentionItem): string {
  const who = providerName(a.provider);
  return a.kind === "approval" ? `${who} is waiting for plan approval` : `A ${who} chat needs you`;
}

async function remindIn10m(a: AttentionItem): Promise<boolean> {
  let { granted } = await Notifications.getPermissionsAsync();
  if (!granted) ({ granted } = await Notifications.requestPermissionsAsync());
  if (!granted) return false;
  await Notifications.scheduleNotificationAsync({
    content: { title: "AI Companion", body: reminderText(a), data: { screen: "now" } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 600 },
  });
  return true;
}

/** "resets 3:40 PM" today, "resets Fri" later, "reset" once passed. */
function resetText(resetsAt: number | null, now: number): string | null {
  if (!resetsAt) return null;
  if (resetsAt <= now) return "window reset";
  const sameDay = new Date(resetsAt).toDateString() === new Date(now).toDateString();
  return sameDay ? `resets ${clock(resetsAt)}` : `resets ${new Date(resetsAt).toLocaleDateString("en-US", { weekday: "short" })}`;
}

function dialProps(limits: UsageLimits | null, now: number, fallback: string, online: boolean) {
  const { limit, expired } = activeLimit(limits, now);
  if (!limit) return { percent: null, sub: fallback, tag: undefined };
  const reset = resetText(limit.resetsAt, now);
  const sub = reset ? `${windowLabel(limit.windowMinutes)}\n${reset}` : windowLabel(limit.windowMinutes);
  const live = online && !expired && limits?.source !== "transcript";
  return { percent: limit.usedPercent, sub, tag: live ? "live" : "last reported" };
}

/** `online` is false while the phone cannot reach the PC, so cached numbers are not called live. */
type Props = { summary: MobileSummary; refresh: Refresh; online?: boolean };

export function NowPage({ summary: s, refresh, online = true }: Props) {
  const now = Date.now();
  const { width } = useWindowDimensions();
  const dialSize = Math.max(112, Math.min(150, Math.floor((Math.min(width, 440) - 96) / 2)));
  const claude = dialProps(s.claudeLimits, now, describeClaudeStatus(s.claudeLimitsStatus, s.claudeLimits), online);
  const codex = dialProps(s.codexLimits, now, "No reading yet", online);
  const today = s.today.all;
  const split = today.tokens > 0 ? Math.round((s.today.claude.tokens / today.tokens) * 100) : 0;

  return (
    <Page refresh={refresh}>
      <HudPanel title="Allowance" delay={enter(0)}>
        <View style={styles.dials}>
          <HudDial size={dialSize} color={color.claude} label="Claude" delay={enter(0)} {...claude} />
          <HudDial size={dialSize} color={color.codex} label="Codex" delay={enter(1)} {...codex} />
        </View>
      </HudPanel>

      <HudPanel
        title="Today"
        right={<Text style={styles.date}>{new Date(now).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</Text>}
        delay={enter(1)}
      >
        <Stat
          label="tokens"
          value={<CountUp value={today.tokens} format={formatTokens} delay={enter(1)} style={[styles.hero]} />}
        />
        {today.tokens > 0 && (
          <View style={styles.split}>
            <SplitBar
              height={4}
              parts={[
                { value: s.today.claude.tokens, color: color.claude },
                { value: s.today.codex.tokens, color: color.codex },
              ]}
              accessibilityLabel={`Claude ${split} percent, Codex ${100 - split} percent of today's tokens`}
            />
            <View style={styles.keys}>
              <Key tint={color.claude} label={`Claude ${formatTokens(s.today.claude.tokens)}`} />
              <Key tint={color.codex} label={`Codex ${formatTokens(s.today.codex.tokens)}`} />
            </View>
          </View>
        )}
        <View style={styles.grid}>
          <Stat style={styles.cell} label="sessions" value={String(today.sessions)} />
          <Stat style={styles.cell} label="active" value={formatDuration(today.activeTimeMs)} />
          <Stat style={styles.cell} label="API est." value={formatCost(today.cost)} />
          <Stat style={styles.cell} label="cache saved" value={formatCost(today.cacheSavings)} />
        </View>
      </HudPanel>

      <NeedsYou items={s.attention} now={now} delay={enter(2)} />
    </Page>
  );
}

function NeedsYou({ items, now, delay }: { items: AttentionItem[]; now: number; delay: number }) {
  useSyncExternalStore(subscribe, () => version, () => version);
  const open = items.filter((a) => !dismissed.has(noticeKey(a)));
  const waiting = open.length > 0;
  return (
    <HudPanel
      title="Needs you"
      tone={waiting ? "attention" : "default"}
      right={waiting ? <Text style={styles.count}>{open.length}</Text> : undefined}
      delay={delay}
    >
      {waiting ? (
        <View style={styles.list}>
          {open.map((a) => (
            <Notice key={noticeKey(a)} item={a} now={now} />
          ))}
        </View>
      ) : (
        <Text style={styles.calm}>Nothing is waiting.</Text>
      )}
    </HudPanel>
  );
}

function Notice({ item, now }: { item: AttentionItem; now: number }) {
  const [reminded, setReminded] = useState<"idle" | "set" | "denied">("idle");
  const what = item.kind === "approval" ? "Plan to approve" : "Question waiting";
  const remind = async () => {
    try {
      setReminded((await remindIn10m(item)) ? "set" : "denied");
    } catch {
      setReminded("denied");
    }
  };
  return (
    <View style={styles.notice}>
      <View style={styles.noticeHead}>
        <ProviderDot provider={item.provider} />
        <View style={styles.noticeText}>
          <Text style={styles.what}>{what}</Text>
          <Text style={styles.meta} numberOfLines={1}>
            {providerName(item.provider)} · {item.project} · {formatAgo(item.requestedAt, now)}
          </Text>
        </View>
      </View>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${what.toLowerCase()} in ${item.project}`}
          onPress={() => dismiss(noticeKey(item))}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={styles.buttonText}>Dismiss</Text>
        </Pressable>
        {Platform.OS !== "web" && (
          <Pressable
            accessibilityRole="button"
            disabled={reminded === "set"}
            onPress={remind}
            style={({ pressed }) => [styles.button, styles.primary, pressed && styles.pressed]}
          >
            <Text style={[styles.buttonText, styles.primaryText]}>
              {reminded === "set" ? "Reminder set" : reminded === "denied" ? "Notifications off" : "Remind in 10m"}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dials: { flexDirection: "row", justifyContent: "space-around", alignItems: "flex-start", gap: space.sm },
  date: { fontFamily: font.mono, fontSize: 11, color: color.muted },
  hero: { fontFamily: font.monoBold, fontSize: 34, color: color.accentBright, letterSpacing: -1, textShadowColor: "rgba(167, 139, 250, 0.45)", textShadowRadius: 12 },
  split: { marginTop: space.md, gap: 6 },
  keys: { flexDirection: "row", gap: space.lg },
  grid: { flexDirection: "row", flexWrap: "wrap", marginTop: space.lg, rowGap: space.md, borderTopWidth: 1, borderTopColor: color.lineSoft, paddingTop: space.md },
  cell: { width: "50%" },
  count: { fontFamily: font.monoBold, fontSize: 13, color: color.attention },
  list: { gap: space.md },
  calm: { fontFamily: font.body, fontSize: 14, color: color.muted },
  notice: { gap: space.sm, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.attentionLine },
  noticeHead: { flexDirection: "row", alignItems: "center", gap: space.md },
  noticeText: { flex: 1, gap: 2 },
  what: { fontFamily: font.bodySemi, fontSize: 15, color: color.textStrong },
  meta: { fontFamily: font.mono, fontSize: 11, color: color.muted },
  actions: { flexDirection: "row", gap: space.sm, justifyContent: "flex-end" },
  button: { minHeight: 44, paddingHorizontal: space.md, borderRadius: 4, borderWidth: 1, borderColor: color.attentionLine, alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: color.accentSoft, borderColor: color.ring },
  pressed: { opacity: 0.7 },
  buttonText: { fontFamily: font.mono, fontSize: 12, letterSpacing: 0.6, color: color.attention },
  primaryText: { color: color.accentBright },
});
