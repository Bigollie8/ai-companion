// Cover-screen project detail (on the open book, detail replaces the list in place).
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Backdrop, HudPanel } from "../../hud";
import { BackButton, ProjectDetail } from "../../screens/ProjectDetail";
import { Muted } from "../../screens/parts";
import { useConnection } from "../../state/ConnectionProvider";
import { space } from "../../theme/tokens";

export default function ProjectRoute() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const router = useRouter();
  const { conn, refresh } = useConnection();
  const project = conn.summary?.projects.find((p) => p.key === key);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/home"));

  return (
    <Backdrop>
      <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
        {project ? (
          <ProjectDetail project={project} refresh={refresh} onBack={back} />
        ) : (
          <View style={styles.missing}>
            <BackButton onPress={back} />
            <HudPanel title="Project">
              <Muted>This project is no longer in the summary.</Muted>
            </HudPanel>
          </View>
        )}
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  missing: { padding: space.lg, gap: space.md },
});
