import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, font, space } from "../theme/tokens";
import { PAGE_TABS, TAB_LABEL, type Tab } from "./tabs";

/** Open layout: tab strip at the top of the right page. */
export function PageTabs({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {PAGE_TABS.map((t) => {
        const on = t === tab;
        return (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityLabel={TAB_LABEL[t]}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(t)}
            style={[styles.tab, on && styles.on]}
          >
            <Text style={[styles.text, { color: on ? color.accentBright : color.muted }]}>{TAB_LABEL[t].toUpperCase()}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.xs, paddingHorizontal: space.lg, paddingTop: space.sm, borderBottomWidth: 1, borderBottomColor: color.lineSoft },
  tab: { paddingHorizontal: space.md, paddingVertical: space.md, minHeight: 44, justifyContent: "center", borderBottomWidth: 2, borderBottomColor: "transparent" },
  on: { borderBottomColor: color.accent },
  text: { fontFamily: font.mono, fontSize: 11, letterSpacing: 1.4 },
});
