// Mirrors the JSON built by `summary()` in src-tauri/src/mobile.rs.

export interface Day {
  tokens: number;
  sessions: number;
  activeTimeMs: number;
  cost: number;
  cacheSavings: number;
}

export interface HourBucket {
  hour: number;
  claude: number;
  codex: number;
}

export interface AttentionItem {
  sessionId: string;
  requestId: string;
  provider: "claude" | "codex";
  /** "Private project" when hidden on the desktop. */
  project: string;
  kind: "question" | "approval";
  requestedAt: number;
}

export interface SessionItem {
  sessionId: string;
  provider: "claude" | "codex";
  project: string;
  model: string;
  startedAt: number;
  lastMessageAt: number;
  activeTimeMs: number;
  messageCount: number;
  tokens: number;
  cost: number;
  peakContextPct: number;
  autoCompactions: number;
}

export interface ProjectItem {
  /** `private-<n>` for hidden projects. */
  key: string;
  name: string;
  private: boolean;
  sessions: number;
  lastActiveAt: number;
  claudeTokens: number;
  codexTokens: number;
  cost: number;
  cacheHitPct: number;
  daily14: number[];
}

export interface DailyItem {
  date: string;
  tokens: number;
  sessions: number;
  cost: number;
}

export interface Insights {
  cacheHitPct: number;
  cacheSavings: number;
  models: { model: string; tokens: number }[];
  costSplit: { input: number; output: number; cache: number };
  compactedSessionsThisWeek: number;
}

export interface UsageLimit {
  usedPercent: number;
  windowMinutes: number;
  resetsAt: number | null;
}

export interface UsageLimits {
  observedAt: number;
  primary: UsageLimit | null;
  secondary: UsageLimit | null;
  source?: "live" | "transcript";
}

export type ClaudeLimitsStatus = "pending" | "ok" | "off" | "no-credentials" | "expired" | "error";

export interface WeekMetrics {
  tokens: number;
  cost: number;
  sessions: number;
  activeTimeMs: number;
}

export interface MobileSummary {
  v: number;
  generatedAt: number;
  pcName: string;
  claudeLimits: UsageLimits | null;
  codexLimits: UsageLimits | null;
  claudeLimitsStatus: ClaudeLimitsStatus;
  streak: number;
  weekComparison: { thisWeek: WeekMetrics; lastWeek: WeekMetrics } | null;
  today: { all: Day; claude: Day; codex: Day };
  hourly: HourBucket[];
  attention: AttentionItem[];
  sessions: SessionItem[];
  projects: ProjectItem[];
  daily: DailyItem[];
  insights: Insights;
}

export interface Pairing {
  lan: string | null;
  tailscale: string | null;
  port: number;
  token: string;
  pcName: string;
}
