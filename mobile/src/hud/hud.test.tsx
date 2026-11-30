import React from "react";
import { AccessibilityInfo } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import { CountUp, Heatmap, HudDial, HudPanel, LiveDot, SplitBar, StackedBars, heatLevels } from "./index";

function mockReduceMotion(on: boolean) {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(on);
}

beforeEach(() => {
  jest.useFakeTimers();
  mockReduceMotion(false);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

/** Let pending promises (reduce-motion query) settle, then run `ms` of animation frames. */
async function settle(ms = 0) {
  await act(async () => {});
  if (ms > 0) await act(async () => jest.advanceTimersByTime(ms));
}

describe("HudDial", () => {
  it("counts up to the percent and exposes an accessible label", async () => {
    await render(<HudDial percent={62} color="#fb923c" size={160} label="Claude" sub="resets in 3h" />);
    await settle(1500);
    expect(screen.getByText("62%")).toBeTruthy();
    expect(screen.getByLabelText("Claude 62 percent used, resets in 3h")).toBeTruthy();
  });

  it("shows a dash and an empty track for null", async () => {
    await render(<HudDial percent={null} color="#34d399" size={160} label="Codex" sub="no data" />);
    await settle(1500);
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.queryByText(/%$/)).toBeNull();
    expect(screen.getByLabelText("Codex no data, no data")).toBeTruthy();
  });
});

describe("CountUp", () => {
  it("shows the final value without animating when reduce motion is on", async () => {
    mockReduceMotion(true);
    await render(<CountUp value={1234} format={(n) => String(Math.round(n))} />);
    await settle(0);
    expect(screen.getByText("1234")).toBeTruthy();
  });

  it("animates from the previous value to the new one", async () => {
    const format = (n: number) => String(Math.round(n));
    await render(<CountUp value={100} format={format} />);
    await settle(1000);
    expect(screen.getByText("100")).toBeTruthy();
    await screen.rerender(<CountUp value={200} format={format} />);
    await settle(100);
    const mid = Number(screen.getByText(/^\d+$/).props.children);
    expect(mid).toBeGreaterThan(100);
    expect(mid).toBeLessThan(200);
    await settle(1000);
    expect(screen.getByText("200")).toBeTruthy();
  });
});

describe("Heatmap", () => {
  it("renders one cell per value", async () => {
    const values = Array.from({ length: 126 }, (_, i) => i % 5);
    await render(<Heatmap values={values} columns={18} cellSize={12} />);
    expect(screen.getAllByTestId("heat-cell")).toHaveLength(126);
  });

  it("buckets non-zero values into four levels by quantile, zero stays level 0", () => {
    expect(heatLevels([0, 1, 2, 3, 4, 0])).toEqual([0, 1, 2, 3, 4, 0]);
    expect(heatLevels([0, 0])).toEqual([0, 0]);
    expect(heatLevels([5, 5, 5])).toEqual([1, 1, 1]);
  });
});

describe("smaller pieces", () => {
  it("render without crashing", async () => {
    await render(
      <HudPanel title="Usage" tone="attention" delay={80}>
        <StackedBars data={[{ label: "M", a: 2, b: 1 }, { a: 0, b: 0 }]} colorA="#fb923c" colorB="#34d399" height={60} />
        <SplitBar parts={[{ value: 3, color: "#fb923c" }, { value: 1, color: "#34d399" }]} height={6} />
        <LiveDot state="live" />
      </HudPanel>,
    );
    await settle(3000);
    expect(screen.getByText("USAGE")).toBeTruthy();
    expect(screen.getByLabelText("Live")).toBeTruthy();
  });

  it("panel titles are headers; labelled charts are announced as images", async () => {
    await render(
      <HudPanel title="Usage">
        <StackedBars data={[{ a: 2, b: 1 }]} colorA="#fb923c" colorB="#34d399" height={60} accessibilityLabel="Tokens by hour, peak 2 PM" />
        <SplitBar parts={[{ value: 62, color: "#fb923c" }, { value: 38, color: "#34d399" }]} height={6} accessibilityLabel="Claude 62 percent, Codex 38 percent" />
      </HudPanel>,
    );
    await settle(3000);
    expect(screen.getByRole("header", { name: "Usage" })).toBeTruthy();
    expect(screen.getByRole("image", { name: "Tokens by hour, peak 2 PM" })).toBeTruthy();
    expect(screen.getByRole("image", { name: "Claude 62 percent, Codex 38 percent" })).toBeTruthy();
  });

  it("dial label reads a multi-line sub as one phrase", async () => {
    await render(<HudDial percent={62} color="#fb923c" size={120} label="Claude" sub={"5-hour window\nresets 3:40 PM"} />);
    await settle(1500);
    expect(screen.getByLabelText("Claude 62 percent used, 5-hour window, resets 3:40 PM")).toBeTruthy();
  });
});
