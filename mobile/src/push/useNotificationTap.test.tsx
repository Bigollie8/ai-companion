import { renderHook, waitFor } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { useNotificationTap } from "./useNotificationTap";

const mockNavigate = jest.fn();
let mockNavKey: string | undefined = "root";
jest.mock("expo-router", () => ({
  useRouter: () => ({ navigate: mockNavigate }),
  useRootNavigationState: () => ({ key: mockNavKey }),
}));
jest.mock("expo-notifications", () => ({
  addNotificationResponseReceivedListener: jest.fn(),
  getLastNotificationResponseAsync: jest.fn(),
}));

const N = Notifications as jest.Mocked<typeof Notifications>;
const response = (id: string) => ({ notification: { request: { identifier: id } } }) as never;
let listener: (r: never) => void;
const remove = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mockNavKey = "root";
  N.addNotificationResponseReceivedListener.mockImplementation(((l: (r: never) => void) => {
    listener = l;
    return { remove };
  }) as never);
  N.getLastNotificationResponseAsync.mockResolvedValue(null);
});

it("a live tap opens /home", async () => {
  await renderHook(() => useNotificationTap());
  listener(response("a"));
  expect(mockNavigate).toHaveBeenCalledWith("/home");
});

it("a cold-start tap opens /home once, and the same tap from the listener is deduped", async () => {
  N.getLastNotificationResponseAsync.mockResolvedValue(response("a"));
  await renderHook(() => useNotificationTap());
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(1));
  listener(response("a"));
  expect(mockNavigate).toHaveBeenCalledTimes(1);
  listener(response("b"));
  expect(mockNavigate).toHaveBeenCalledTimes(2);
});

it("does nothing until the root navigator is ready", async () => {
  mockNavKey = undefined;
  N.getLastNotificationResponseAsync.mockResolvedValue(response("a"));
  const { rerender } = await renderHook(() => useNotificationTap());
  await Promise.resolve();
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(N.getLastNotificationResponseAsync).not.toHaveBeenCalled();
  mockNavKey = "root";
  await rerender({});
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(1));
});
