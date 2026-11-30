import type { DailyItem, Insights, ProjectItem } from "../api/types";
import { contextTip, heatValues, projectShares, weekDelta } from "./derive";

const project = (claudeTokens: number, codexTokens: number): ProjectItem => ({
  key: `p${claudeTokens}-${codexTokens}`,
  name: "sample",
  private: false,
  sessions: 1,
  lastActiveAt: 0,
  claudeTokens,
  codexTokens,
  cost: 0,
  cacheHitPct: 0,
  daily14: [],
});

/** `count` consecutive days ending on `last` (YYYY-MM-DD), tokens 1..count oldest first. */
function days(last: string, count: number): DailyItem[] {
  const [y, m, d] = last.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(y, m - 1, d - (count - 1 - i));
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return { date: iso, tokens: i + 1, sessions: 1, cost: 0 };
  });
}

describe("projectShares", () => {
  it("scales each project against the largest total", () => {
    expect(projectShares([project(60, 40), project(25, 25), project(0, 0)])).toEqual([
      { claudePct: 60, codexPct: 40 },
      { claudePct: 25, codexPct: 25 },
      { claudePct: 0, codexPct: 0 },
    ]);
  });

  it("returns zeros when nothing has tokens", () => {
    expect(projectShares([project(0, 0)])).toEqual([{ claudePct: 0, codexPct: 0 }]);
    expect(projectShares([])).toEqual([]);
  });
});

describe("weekDelta", () => {
  it("formats growth and decline with signs", () => {
    expect(weekDelta(134, 100)).toBe("+34%");
    expect(weekDelta(95, 100)).toBe("−5%");
    expect(weekDelta(100, 100)).toBe("+0%");
  });

  it("is a dash when last week was zero", () => {
    expect(weekDelta(50, 0)).toBe("—");
    expect(weekDelta(0, 0)).toBe("—");
  });
});

describe("heatValues", () => {
  // 2026-12-02 is a Wednesday.
  it("ends the last Monday-first column on today and pads the rest of the week", () => {
    const daily = days("2026-12-02", 126);
    const v = heatValues(daily);
    expect(v).toHaveLength(126);
    const last = v.slice(119);
    // Mon, Tue, Wed have values; Thu-Sun are padding.
    expect(last.slice(0, 3)).toEqual([124, 125, 126]);
    expect(last.slice(3)).toEqual([0, 0, 0, 0]);
    // Today's cell is the final real value.
    expect(v[121]).toBe(daily[daily.length - 1].tokens);
    // Overflow dropped from the front: 4 oldest days do not fit.
    expect(v[0]).toBe(5);
  });

  it("pads the front with zeros when there is little history", () => {
    const v = heatValues(days("2026-12-02", 3));
    expect(v).toHaveLength(126);
    expect(v.slice(0, 119).every((x) => x === 0)).toBe(true);
    expect(v.slice(119, 122)).toEqual([1, 2, 3]);
  });

  it("fills the whole grid when today is Sunday", () => {
    const v = heatValues(days("2026-12-06", 126));
    expect(v[125]).toBe(126);
    expect(v[0]).toBe(1);
  });

  it("is all zeros with no data", () => {
    expect(heatValues([])).toEqual(Array(126).fill(0));
  });
});

describe("contextTip", () => {
  const insights = (n: number): Insights => ({
    cacheHitPct: 0,
    cacheSavings: 0,
    models: [],
    costSplit: { input: 0, output: 0, cache: 0 },
    compactedSessionsThisWeek: n,
  });

  it("names the count when sessions hit the limit", () => {
    expect(contextTip(insights(3))).toBe(
      "3 long sessions hit the context limit this week. Starting fresh sooner keeps cache hits higher.",
    );
  });

  it("is null when none did", () => {
    expect(contextTip(insights(0))).toBeNull();
  });
});
