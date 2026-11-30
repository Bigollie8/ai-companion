import React from "react";
import { AccessibilityInfo, Platform } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { emptySummary, sampleSummary } from "../fixtures/summary";
import { HistoryPage } from "./HistoryPage";
import { InsightsPage } from "./InsightsPage";
import { NowPage, reminderText } from "./NowPage";
import { ProjectsPage } from "./ProjectsPage";
import { TodayPage } from "./TodayPage";

jest.mock("expo-notifications", () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  SchedulableTriggerInputTypes: { TIME_INTERVAL: "timeInterval" },
}));
jest.mock("expo-haptics", () => ({ impactAsync: jest.fn(() => Promise.resolve()), ImpactFeedbackStyle: { Light: "light" } }));
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

const refresh = jest.fn(() => Promise.resolve());
const settle = () => act(async () => {});

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.clearAllMocks();
});
afterEach(() => jest.restoreAllMocks());

describe("NowPage", () => {
  it("shows dials, today and the waiting chats", async () => {
    await render(<NowPage summary={sampleSummary()} refresh={refresh} />);
    await settle();
    expect(screen.getByRole("header", { name: "Needs you" })).toBeTruthy();
    expect(screen.getByLabelText(/^Claude 62 percent used, 5-hour window, resets /)).toBeTruthy();
    expect(screen.getByText("62%")).toBeTruthy();
    expect(screen.getByText("31%")).toBeTruthy();
    expect(screen.getByText("1.2M")).toBeTruthy();
    expect(screen.getByText("Plan to approve")).toBeTruthy();
    expect(screen.getByText("Question waiting")).toBeTruthy();
  });

  it("tags dials last reported while the PC is unreachable", async () => {
    await render(<NowPage summary={sampleSummary()} refresh={refresh} online={false} />);
    await settle();
    expect(screen.queryByText("live")).toBeNull();
    expect(screen.getAllByText(/last reported/i).length).toBeGreaterThan(0);
  });

  it("says nothing is waiting with an empty summary", async () => {
    await render(<NowPage summary={emptySummary()} refresh={refresh} />);
    await settle();
    expect(screen.getByText("Nothing is waiting.")).toBeTruthy();
    expect(screen.getByLabelText(/^Claude no data/)).toBeTruthy();
  });

  it("dismisses a notice for the rest of the app session", async () => {
    const s = sampleSummary();
    await render(<NowPage summary={s} refresh={refresh} />);
    await settle();
    await fireEvent.press(screen.getByLabelText("Dismiss question waiting in sample-web"));
    expect(screen.queryByText("Question waiting")).toBeNull();
    await screen.unmount();
    await render(<NowPage summary={s} refresh={refresh} />);
    await settle();
    expect(screen.queryByText("Question waiting")).toBeNull();
    expect(screen.getByText("Plan to approve")).toBeTruthy();
  });

  it("schedules a provider-only reminder in 10 minutes", async () => {
    const os = Platform.OS;
    Platform.OS = "ios";
    try {
      (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ granted: false });
      (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
      await render(<NowPage summary={sampleSummary()} refresh={refresh} />);
      await settle();
      await fireEvent.press(screen.getAllByText("Remind in 10m")[0]);
      expect(Notifications.requestPermissionsAsync).toHaveBeenCalled();
      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
        content: { title: "AI Companion", body: "Claude is waiting for plan approval", data: { screen: "now" } },
        trigger: { type: "timeInterval", seconds: 600 },
      });
      expect(screen.getByText("Reminder set")).toBeTruthy();
    } finally {
      Platform.OS = os;
    }
  });

  it("reminder text never names the project", () => {
    const a = sampleSummary().attention[1];
    expect(reminderText(a)).toBe("A Codex chat needs you");
  });
});

describe("other pages", () => {
  it("Today labels the hourly chart and lists today's sessions", async () => {
    await render(<TodayPage summary={sampleSummary()} refresh={refresh} />);
    await settle();
    expect(screen.getByRole("image", { name: /^Tokens by hour, peak / })).toBeTruthy();
    expect(screen.getAllByText("Opus 5").length).toBeGreaterThan(0);
  });

  it("Projects opens the detail route on the cover screen and in place on a book page", async () => {
    await render(<ProjectsPage summary={sampleSummary()} refresh={refresh} place="cover" />);
    await settle();
    await fireEvent.press(screen.getByRole("button", { name: /^sample-api,/ }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/project/[key]", params: { key: "sample-api" } });
    await screen.unmount();

    await render(<ProjectsPage summary={sampleSummary()} refresh={refresh} place="right" />);
    await settle();
    await fireEvent.press(screen.getByRole("button", { name: /^sample-web,/ }));
    expect(screen.getByText("Last active")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Back to Projects"));
    expect(screen.getByRole("button", { name: /^sample-cli,/ })).toBeTruthy();
  });

  it("History shows week deltas and Insights shows the cost note and tip", async () => {
    await render(<HistoryPage summary={sampleSummary()} refresh={refresh} />);
    await settle();
    expect(screen.getByText("+34%")).toBeTruthy();
    await screen.unmount();

    await render(<InsightsPage summary={sampleSummary()} refresh={refresh} />);
    await settle();
    expect(screen.getByText("Estimate at API rates; you pay a flat plan.")).toBeTruthy();
    expect(screen.getByText(/^3 long sessions hit the context limit/)).toBeTruthy();
    expect(screen.getByRole("image", { name: /^Opus 5 \d+ percent/ })).toBeTruthy();
  });

  it("pages render with an empty summary", async () => {
    for (const Page of [TodayPage, HistoryPage, InsightsPage]) {
      await render(<Page summary={emptySummary()} refresh={refresh} />);
      await settle();
      await screen.unmount();
    }
    await render(<ProjectsPage summary={emptySummary()} refresh={refresh} place="cover" />);
    await settle();
    expect(screen.getByText("No projects yet.")).toBeTruthy();
  });
});
