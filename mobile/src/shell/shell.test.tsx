import React from "react";
import { AccessibilityInfo, Text, useWindowDimensions } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppShell } from "./AppShell";
import { useConnection } from "../state/ConnectionProvider";

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../state/ConnectionProvider", () => ({ useConnection: jest.fn() }));

const dims = (width: number, height: number) =>
  (useWindowDimensions as unknown as jest.Mock).mockReturnValue({ width, height, scale: 3, fontScale: 1 });

function conn(over: Record<string, unknown> = {}, staleForMs: number | null = null) {
  (useConnection as jest.Mock).mockReturnValue({
    conn: { status: "live", via: "lan", lastOkAt: Date.now(), summary: null, failures: 0, ...over },
    pairing: { pcName: "Studio PC" },
    staleForMs,
  });
}

const renderShell = (onSettings = jest.fn()) =>
  render(<AppShell onSettings={onSettings} render={(tab, place) => <Text>{`${place}:${tab}`}</Text>} />);

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  conn();
});
afterEach(() => jest.restoreAllMocks());

describe("AppShell", () => {
  it("folded: bottom tab bar with 5 tabs, no crease", async () => {
    dims(390, 844);
    await renderShell();
    expect(screen.getAllByRole("tab")).toHaveLength(5);
    expect(screen.queryByTestId("crease")).toBeNull();
    expect(screen.getByText("cover:now")).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole("tab", { name: "History" })));
    expect(screen.getByText("cover:history")).toBeTruthy();
  });

  it("open: Now page left, 4 page tabs right, crease", async () => {
    dims(860, 760);
    await renderShell();
    expect(screen.getByText("left:now")).toBeTruthy();
    expect(screen.getByText("right:today")).toBeTruthy();
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    expect(screen.getByTestId("crease")).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole("tab", { name: "Insights" })));
    expect(screen.getByText("right:insights")).toBeTruthy();
  });

  it("header shows status text and settings button", async () => {
    dims(390, 844);
    const onSettings = jest.fn();
    await renderShell(onSettings);
    expect(screen.getByText("Studio PC")).toBeTruthy();
    expect(screen.getByText("Synced just now")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Settings"));
    expect(onSettings).toHaveBeenCalled();
  });

  it("stale and connecting header text", async () => {
    dims(390, 844);
    conn({ status: "stale", lastOkAt: 1 }, 14 * 60_000);
    const { unmount } = await renderShell();
    expect(screen.getByText("Offline · last data 14m ago")).toBeTruthy();
    unmount();
    conn({ status: "connecting", lastOkAt: null });
    await renderShell();
    expect(screen.getByText("Connecting…")).toBeTruthy();
  });
});
