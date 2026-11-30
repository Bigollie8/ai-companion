// Pure helpers that shape summary data for the screens.
import type { DailyItem, Insights, ProjectItem } from "../api/types";

const HEAT_DAYS = 126;

/** Each project's Claude and Codex tokens as a percent of the largest project's total (for list bars). */
export function projectShares(projects: ProjectItem[]): { claudePct: number; codexPct: number }[] {
  const max = Math.max(0, ...projects.map((p) => p.claudeTokens + p.codexTokens));
  return projects.map((p) =>
    max > 0 ? { claudePct: (p.claudeTokens / max) * 100, codexPct: (p.codexTokens / max) * 100 } : { claudePct: 0, codexPct: 0 },
  );
}

/** Change from last week: `+34%`, `−5%` (true minus), or `—` when last week was zero. */
export function weekDelta(thisWeek: number, lastWeek: number): string {
  if (!lastWeek || !Number.isFinite(thisWeek) || !Number.isFinite(lastWeek)) return "—";
  const pct = Math.round(((thisWeek - lastWeek) / lastWeek) * 100);
  return pct < 0 ? `−${-pct}%` : `+${pct}%`;
}

/** Monday = 0 … Sunday = 6 for a `YYYY-MM-DD` date, read as a calendar date. */
function weekdayMondayFirst(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return (day + 6) % 7;
}

/**
 * 126 heatmap values, column-major with Monday-first weeks. The last entry of `daily`
 * (oldest first, ending today) lands in the last column on its weekday; the rest of that
 * week is zero padding. Days that do not fit are dropped from the front; missing days are zeros.
 */
export function heatValues(daily: DailyItem[]): number[] {
  if (daily.length === 0) return Array(HEAT_DAYS).fill(0);
  const today = daily[daily.length - 1];
  const tail = 6 - weekdayMondayFirst(today.date);
  const fit = HEAT_DAYS - tail;
  const real = daily.slice(-fit).map((d) => (Number.isFinite(d.tokens) ? d.tokens : 0));
  return [...Array(fit - real.length).fill(0), ...real, ...Array(tail).fill(0)];
}

/** Advice when long sessions ran into the context limit this week, else null. */
export function contextTip(insights: Insights): string | null {
  const n = insights.compactedSessionsThisWeek;
  if (!n || n <= 0) return null;
  return `${n} long ${n === 1 ? "session" : "sessions"} hit the context limit this week. Starting fresh sooner keeps cache hits higher.`;
}
