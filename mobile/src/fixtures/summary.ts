// SAMPLE DATA ONLY. Invented numbers for tests and the dev-only /dev-screens route;
// never shown to a paired user. Names are deliberately "sample-*".
import type { MobileSummary, SessionItem } from "../api/types";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function session(i: number, now: number, over: Partial<SessionItem>): SessionItem {
  const last = now - i * 47 * MIN;
  return {
    sessionId: `sample-session-${i}`,
    provider: i % 3 === 1 ? "codex" : "claude",
    project: ["sample-api", "sample-web", "sample-cli", "Private project"][i % 4],
    model: i % 3 === 1 ? "gpt-5.3-codex" : i % 2 ? "claude-sonnet-4-6" : "claude-opus-5",
    startedAt: last - (20 + (i % 5) * 9) * MIN,
    lastMessageAt: last,
    activeTimeMs: (12 + (i % 6) * 7) * MIN,
    messageCount: 8 + ((i * 13) % 40),
    tokens: 40_000 + ((i * 73_000) % 410_000),
    cost: 0.3 + ((i * 37) % 90) / 20,
    peakContextPct: 30 + ((i * 17) % 65),
    autoCompactions: i % 7 === 0 ? 1 : 0,
    ...over,
  };
}

/** A realistic but obviously fake summary, with times relative to `now`. */
export function sampleSummary(now: number = Date.now()): MobileSummary {
  const today = new Date(now);
  const day = { tokens: 1_240_000, sessions: 10, activeTimeMs: 2 * HOUR + 40 * MIN, cost: 5.4, cacheSavings: 3.1 };
  return {
    v: 1,
    generatedAt: now,
    pcName: "Sample PC",
    claudeLimits: {
      observedAt: now - 2 * MIN,
      primary: { usedPercent: 62, windowMinutes: 300, resetsAt: now + 3 * HOUR + 12 * MIN },
      secondary: { usedPercent: 28, windowMinutes: 10_080, resetsAt: now + 4 * DAY },
      source: "live",
    },
    codexLimits: {
      observedAt: now - 40 * MIN,
      primary: { usedPercent: 31, windowMinutes: 10_080, resetsAt: now + 3 * DAY },
      secondary: null,
      source: "transcript",
    },
    claudeLimitsStatus: "ok",
    streak: 9,
    weekComparison: {
      thisWeek: { tokens: 6_800_000, cost: 31.2, sessions: 42, activeTimeMs: 14 * HOUR },
      lastWeek: { tokens: 5_070_000, cost: 33.0, sessions: 38, activeTimeMs: 12 * HOUR },
    },
    today: {
      all: day,
      claude: { tokens: 880_000, sessions: 7, activeTimeMs: 2 * HOUR, cost: 4.1, cacheSavings: 2.6 },
      codex: { tokens: 360_000, sessions: 3, activeTimeMs: 40 * MIN, cost: 1.3, cacheSavings: 0.5 },
    },
    hourly: Array.from({ length: 24 }, (_, hour) => {
      const busy = hour >= 9 && hour <= 22 ? Math.sin(((hour - 9) / 13) * Math.PI) : 0;
      return { hour, claude: Math.round(busy * 140_000), codex: Math.round(busy * (hour % 3) * 30_000) };
    }),
    attention: [
      { sessionId: "sample-session-1", requestId: "sample-req-1", provider: "claude", project: "sample-api", kind: "approval", requestedAt: now - 4 * MIN },
      { sessionId: "sample-session-2", requestId: "sample-req-2", provider: "codex", project: "sample-web", kind: "question", requestedAt: now - 11 * MIN },
    ],
    sessions: Array.from({ length: 50 }, (_, i) => session(i, now, {})),
    projects: [
      { key: "sample-api", name: "sample-api", private: false, sessions: 18, lastActiveAt: now - 4 * MIN, claudeTokens: 2_900_000, codexTokens: 700_000, cost: 14.2, cacheHitPct: 81, daily14: [3, 5, 0, 8, 12, 9, 4, 0, 6, 11, 14, 7, 9, 12].map((x) => x * 20_000) },
      { key: "sample-web", name: "sample-web", private: false, sessions: 11, lastActiveAt: now - 11 * MIN, claudeTokens: 900_000, codexTokens: 1_300_000, cost: 8.9, cacheHitPct: 64, daily14: [0, 2, 4, 1, 0, 0, 6, 9, 3, 2, 5, 8, 4, 6].map((x) => x * 15_000) },
      { key: "sample-cli", name: "sample-cli", private: false, sessions: 6, lastActiveAt: now - 2 * DAY, claudeTokens: 640_000, codexTokens: 0, cost: 3.3, cacheHitPct: 72, daily14: [1, 0, 0, 3, 2, 0, 0, 4, 1, 0, 2, 0, 0, 0].map((x) => x * 25_000) },
      { key: "private-1", name: "Private project", private: true, sessions: 3, lastActiveAt: now - 5 * DAY, claudeTokens: 210_000, codexTokens: 90_000, cost: 1.1, cacheHitPct: 55, daily14: [0, 0, 1, 2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0].map((x) => x * 30_000) },
    ],
    daily: Array.from({ length: 126 }, (_, i) => {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (125 - i));
      const quiet = d.getDay() === 0 || (i * 7) % 11 === 0;
      const tokens = quiet ? 0 : Math.round((0.3 + Math.abs(Math.sin(i * 0.9))) * 900_000);
      return { date: iso(d), tokens, sessions: quiet ? 0 : 2 + (i % 6), cost: tokens / 230_000 };
    }),
    insights: {
      cacheHitPct: 74,
      cacheSavings: 12.4,
      models: [
        { model: "claude-opus-5", tokens: 3_100_000 },
        { model: "claude-sonnet-4-6", tokens: 1_400_000 },
        { model: "gpt-5.3-codex", tokens: 1_900_000 },
      ],
      costSplit: { input: 9.8, output: 14.6, cache: 6.8 },
      compactedSessionsThisWeek: 3,
    },
  };
}

/** A summary from a PC with no activity yet. */
export function emptySummary(now: number = Date.now()): MobileSummary {
  const zero = { tokens: 0, sessions: 0, activeTimeMs: 0, cost: 0, cacheSavings: 0 };
  return {
    v: 1,
    generatedAt: now,
    pcName: "Sample PC",
    claudeLimits: null,
    codexLimits: null,
    claudeLimitsStatus: "pending",
    streak: 0,
    weekComparison: null,
    today: { all: zero, claude: zero, codex: zero },
    hourly: Array.from({ length: 24 }, (_, hour) => ({ hour, claude: 0, codex: 0 })),
    attention: [],
    sessions: [],
    projects: [],
    daily: [],
    insights: { cacheHitPct: 0, cacheSavings: 0, models: [], costSplit: { input: 0, output: 0, cache: 0 }, compactedSessionsThisWeek: 0 },
  };
}
