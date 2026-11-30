import { useState } from "react";
import { Redirect } from "expo-router";
import { renderPage, Waiting } from "../screens/renderPage";
import { SettingsSheet } from "../screens/SettingsSheet";
import { AppShell } from "../shell/AppShell";
import { useConnection } from "../state/ConnectionProvider";

export default function Home() {
  const { conn, pairing, refresh, loading } = useConnection();
  const [settings, setSettings] = useState(false);

  if (!loading && (conn.status === "unpaired" || conn.status === "rejected")) return <Redirect href="/pair" />;

  const summary = conn.summary;
  const pcName = pairing?.pcName ?? "your PC";
  return (
    <>
      <AppShell
        onSettings={() => setSettings(true)}
        render={(tab, place) =>
          summary ? renderPage(tab, place, summary, refresh, conn.status === "live") : <Waiting pcName={pcName} offline={conn.status === "stale"} />
        }
      />
      <SettingsSheet visible={settings} onClose={() => setSettings(false)} />
    </>
  );
}
