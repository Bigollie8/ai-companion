import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import Svg, { Path } from "react-native-svg";
import type { MobileSummary, ProjectItem } from "../api/types";
import { HudPanel, SectionLabel, SplitBar } from "../hud";
import { formatAgo, formatTokens } from "../lib/format";
import { color, font, space } from "../theme/tokens";
import { projectShares } from "./derive";
import { enter, Muted, refreshControl, styles as page, usePullRefresh, type Refresh } from "./parts";
import { ProjectDetail } from "./ProjectDetail";

type Props = { summary: MobileSummary; refresh: Refresh; place: "cover" | "left" | "right" };

/** Project list. On the cover screen a tap pushes the detail route; on a book page the detail replaces the list. */
export function ProjectsPage({ summary: s, refresh, place }: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  const { refreshing, onRefresh } = usePullRefresh(refresh);
  const open = selected ? s.projects.find((p) => p.key === selected) : undefined;

  if (open) return <ProjectDetail project={open} refresh={refresh} onBack={() => setSelected(null)} />;

  const shares = projectShares(s.projects);
  const now = Date.now();
  const onOpen = (p: ProjectItem) =>
    place === "cover" ? router.push({ pathname: "/project/[key]", params: { key: p.key } }) : setSelected(p.key);

  return (
    <FlatList
      style={page.fill}
      contentContainerStyle={page.content}
      data={s.projects}
      keyExtractor={(p) => p.key}
      refreshControl={refreshControl(refreshing, onRefresh)}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        s.projects.length > 0 ? (
          <View style={styles.listHead}>
            <SectionLabel>{`Projects · ${s.projects.length}`}</SectionLabel>
            <SectionLabel>Last 30 days</SectionLabel>
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        <HudPanel title="Projects">
          <Muted>No projects yet.</Muted>
        </HudPanel>
      }
      renderItem={({ item, index }) => (
        <ProjectRow item={item} share={shares[index]} now={now} delay={enter(Math.min(index, 8))} onPress={() => onOpen(item)} />
      )}
    />
  );
}

type RowProps = {
  item: ProjectItem;
  share: { claudePct: number; codexPct: number };
  now: number;
  delay: number;
  onPress: () => void;
};

function ProjectRow({ item, share, now, delay, onPress }: RowProps) {
  const total = item.claudeTokens + item.codexTokens;
  const claude = total > 0 ? Math.round((item.claudeTokens / total) * 100) : 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${formatTokens(total)} tokens, Claude ${claude} percent, Codex ${100 - claude} percent`}
      accessibilityHint="Opens project details"
      onPress={onPress}
    >
      {({ pressed }) => (
        <HudPanel delay={delay} style={pressed ? styles.pressed : undefined}>
          <View style={styles.head}>
            <Text style={[styles.name, item.private && styles.private]} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.tokens}>{formatTokens(total)}</Text>
            <Svg width={14} height={14} viewBox="0 0 24 24">
              <Path d="M9 5l7 7-7 7" stroke={color.muted} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </View>
          <SplitBar
            height={5}
            parts={[
              { value: share.claudePct, color: color.claude },
              { value: share.codexPct, color: color.codex },
              { value: Math.max(0, 100 - share.claudePct - share.codexPct), color: "transparent" },
            ]}
          />
          <Text style={styles.meta}>
            {item.sessions} {item.sessions === 1 ? "session" : "sessions"} · {item.lastActiveAt ? formatAgo(item.lastActiveAt, now) : "—"}
          </Text>
        </HudPanel>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  listHead: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 2 },
  pressed: { borderColor: color.ring, backgroundColor: color.raised },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm, marginBottom: space.sm },
  name: { flex: 1, fontFamily: font.heading, fontSize: 16, color: color.textStrong },
  private: { fontFamily: font.body, fontStyle: "italic", color: color.muted },
  tokens: { fontFamily: font.monoBold, fontSize: 14, color: color.accentBright, fontVariant: ["tabular-nums"] },
  meta: { fontFamily: font.mono, fontSize: 11, color: color.muted, marginTop: space.sm },
});
