import { StyleSheet, Text, View } from "react-native";
import type { MobileSummary } from "../api/types";
import { HudPanel, LiveDot } from "../hud";
import type { Place, Tab } from "../shell/AppShell";
import { color, font, space } from "../theme/tokens";
import { HistoryPage } from "./HistoryPage";
import { InsightsPage } from "./InsightsPage";
import { NowPage } from "./NowPage";
import type { Refresh } from "./parts";
import { ProjectsPage } from "./ProjectsPage";
import { TodayPage } from "./TodayPage";

/** The page for a tab, given a summary. Shared by the home route and the dev preview. */
export function renderPage(tab: Tab, place: Place, summary: MobileSummary, refresh: Refresh, online = true) {
  switch (tab) {
    case "now":
      return <NowPage summary={summary} refresh={refresh} online={online} />;
    case "today":
      return <TodayPage summary={summary} refresh={refresh} />;
    case "projects":
      return <ProjectsPage summary={summary} refresh={refresh} place={place} />;
    case "history":
      return <HistoryPage summary={summary} refresh={refresh} />;
    case "insights":
      return <InsightsPage summary={summary} refresh={refresh} />;
  }
}

/** Calm placeholder until the first summary arrives. */
export function Waiting({ pcName, offline }: { pcName: string; offline: boolean }) {
  return (
    <View style={styles.wrap}>
      <HudPanel title={offline ? "Offline" : "Connecting"} right={<LiveDot state={offline ? "stale" : "off"} />}>
        <Text style={styles.text}>{offline ? `Can't reach ${pcName} yet. Retrying…` : `Connecting to ${pcName}…`}</Text>
        <Text style={styles.sub}>
          {offline
            ? "Check that the PC is on and phone access is enabled in the desktop app."
            : "Your numbers appear as soon as the PC answers."}
        </Text>
      </HudPanel>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.lg },
  text: { fontFamily: font.heading, fontSize: 17, color: color.textStrong },
  sub: { fontFamily: font.body, fontSize: 13, lineHeight: 19, color: color.muted, marginTop: space.sm },
});
