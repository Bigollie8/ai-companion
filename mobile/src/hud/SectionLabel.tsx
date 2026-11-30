import type { ReactNode } from "react";
import { StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";
import { color, font } from "../theme/tokens";

/** Small uppercase mono caption used for panel titles and axis labels. */
export function SectionLabel({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.label, style]}>{typeof children === "string" ? children.toUpperCase() : children}</Text>;
}

const styles = StyleSheet.create({
  label: {
    fontFamily: font.mono,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: color.muted,
  },
});
