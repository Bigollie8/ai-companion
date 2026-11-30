import { StyleSheet, Text, View } from "react-native";
import { color, font } from "../theme/tokens";

// Placeholder; replaced by a redirect to the pairing/now screens.
export default function Index() {
  return (
    <View style={styles.root}>
      <Text style={styles.title}>AI Companion</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.ground },
  title: { fontFamily: font.heading, fontSize: 28, color: color.textStrong },
});
