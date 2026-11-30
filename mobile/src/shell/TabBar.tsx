import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { color, font } from "../theme/tokens";
import { COVER_TABS, TAB_LABEL, type Tab } from "./tabs";

function Icon({ tab, tint }: { tab: Tab; tint: string }) {
  const p = { stroke: tint, strokeWidth: 1.8, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      {tab === "now" && (
        <>
          <Circle cx={12} cy={12} r={9} {...p} />
          <Circle cx={12} cy={12} r={3} {...p} />
        </>
      )}
      {tab === "today" && (
        <>
          <Rect x={4} y={5} width={16} height={15} rx={2} {...p} />
          <Path d="M4 10h16M9 3v4M15 3v4" {...p} />
        </>
      )}
      {tab === "projects" && <Path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" {...p} />}
      {tab === "history" && (
        <>
          <Circle cx={12} cy={12} r={9} {...p} />
          <Path d="M12 7v5l3 2" {...p} />
        </>
      )}
      {tab === "insights" && <Path d="M4 20V10M10 20V4M16 20v-8M22 20H2" {...p} />}
    </Svg>
  );
}

/** Folded layout: bottom tab bar. */
export function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {COVER_TABS.map((t) => {
        const on = t === tab;
        const tint = on ? color.accentBright : color.muted;
        return (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityLabel={TAB_LABEL[t]}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(t)}
            style={styles.item}
          >
            <Icon tab={t} tint={tint} />
            <Text style={[styles.label, { color: tint }]}>{TAB_LABEL[t]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    backgroundColor: color.pane,
    borderTopWidth: 1,
    borderTopColor: color.lineSoft,
    paddingTop: 6,
    paddingBottom: 10,
  },
  item: { flex: 1, alignItems: "center", gap: 3, paddingVertical: 4, minHeight: 44 },
  label: { fontFamily: font.mono, fontSize: 10, letterSpacing: 0.8 },
});
