// Dev-only: the real data screens over sample data, without a PC (open /dev-screens).
import { useMemo, useState } from "react";
import { Redirect } from "expo-router";
import { sampleSummary } from "../fixtures/summary";
import { renderPage } from "../screens/renderPage";
import { SettingsSheet } from "../screens/SettingsSheet";
import { AppShell } from "../shell/AppShell";

const noRefresh = async () => {};

export default function DevScreens() {
  const summary = useMemo(() => sampleSummary(), []);
  const [settings, setSettings] = useState(false);
  if (!__DEV__) return <Redirect href="/" />;
  return (
    <>
      <AppShell onSettings={() => setSettings(true)} render={(tab, place) => renderPage(tab, place, summary, noRefresh)} />
      <SettingsSheet visible={settings} onClose={() => setSettings(false)} />
    </>
  );
}
