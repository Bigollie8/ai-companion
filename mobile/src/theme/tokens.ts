export const color = {
  ground: "#0d0b1a",
  pane: "#110e22",
  panel: "#17132e",
  raised: "#1c1736",
  line: "#272146",
  lineSoft: "#221c40",
  track: "#2b2450",
  text: "#ece9ff",
  textStrong: "#f5f3ff",
  muted: "#9b94c4",
  accent: "#a78bfa",
  accentBright: "#d6c8ff",
  accentSoft: "#2d2455",
  claude: "#fb923c",
  codex: "#34d399",
  attention: "#c4b5fd",
  attentionFill: "#1b1540",
  attentionLine: "#4c3d8f",
  ring: "#5b4b9a",
} as const;

export const font = {
  heading: "SpaceGrotesk_600SemiBold",
  headingBold: "SpaceGrotesk_700Bold",
  mono: "JetBrainsMono_400Regular",
  monoBold: "JetBrainsMono_700Bold",
  body: "Inter_400Regular",
  bodyMedium: "Inter_500Medium",
  bodySemi: "Inter_600SemiBold",
} as const;

/** 4-pt spacing scale. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { panel: 18, card: 14, pill: 22 } as const;
