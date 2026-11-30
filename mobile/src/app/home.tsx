import { Text } from "react-native";
import { HudPanel } from "../hud";
import { AppShell, type Tab } from "../shell/AppShell";
import { TAB_LABEL } from "../shell/tabs";
import { color, font, space } from "../theme/tokens";

// Task 14 replaces these placeholders with the real pages.
function Placeholder({ tab }: { tab: Tab }) {
  return (
    <HudPanel title={TAB_LABEL[tab]} style={{ margin: space.lg }}>
      <Text style={{ fontFamily: font.body, color: color.muted }}>Coming soon</Text>
    </HudPanel>
  );
}

export default function Home() {
  return <AppShell render={(tab) => <Placeholder tab={tab} />} />;
}
