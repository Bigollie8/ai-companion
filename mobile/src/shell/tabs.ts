export type Tab = "now" | "today" | "projects" | "history" | "insights";

export const TAB_LABEL: Record<Tab, string> = {
  now: "Now",
  today: "Today",
  projects: "Projects",
  history: "History",
  insights: "Insights",
};

export const COVER_TABS: Tab[] = ["now", "today", "projects", "history", "insights"];
export const PAGE_TABS: Tab[] = ["today", "projects", "history", "insights"];
