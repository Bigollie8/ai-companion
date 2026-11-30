import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { disablePush, enablePush, getPushStatus, hasPendingPush, resyncPush } from "./register";
import type { Pairing } from "../api/types";

jest.mock("expo-device", () => ({ isDevice: true }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { extra: { eas: { projectId: "proj-1" } } } } }));
jest.mock("expo-notifications", () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
}));
const mockMem = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (k: string) => mockMem.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockMem.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockMem.delete(k)),
}));

const N = Notifications as jest.Mocked<typeof Notifications>;
const pairing: Pairing = { lan: "10.0.0.2", tailscale: null, port: 47823, token: "tok", pcName: "PC" };
const fetchMock = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mockMem.clear();
  (Device as { isDevice: boolean }).isDevice = true;
  Platform.OS = "ios";
  fetchMock.mockResolvedValue({ ok: true });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  N.getExpoPushTokenAsync.mockResolvedValue({ data: "ExponentPushToken[x]", type: "expo" });
});

it("denied permission returns denied and posts nothing", async () => {
  N.getPermissionsAsync.mockResolvedValue({ status: "undetermined", canAskAgain: true } as never);
  N.requestPermissionsAsync.mockResolvedValue({ status: "denied", canAskAgain: false } as never);
  expect(await enablePush(pairing, "lan")).toBe("denied");
  expect(fetchMock).not.toHaveBeenCalled();
  expect(N.getExpoPushTokenAsync).not.toHaveBeenCalled();
});

it("granted permission registers the token with the PC and persists the choice", async () => {
  N.getPermissionsAsync.mockResolvedValue({ status: "granted", canAskAgain: true } as never);
  expect(await enablePush(pairing, "lan")).toBe("on");
  expect(N.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: "proj-1" });
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("http://10.0.0.2:47823/v1/push-token");
  expect(init.method).toBe("POST");
  expect(JSON.parse(init.body)).toEqual({ token: "ExponentPushToken[x]" });
  expect(await getPushStatus()).toBe("on");
});

it("web and simulators are unsupported", async () => {
  Platform.OS = "web";
  expect(await enablePush(pairing, "lan")).toBe("unsupported");
  Platform.OS = "ios";
  (Device as { isDevice: boolean }).isDevice = false;
  expect(await enablePush(pairing, "lan")).toBe("unsupported");
  expect(await getPushStatus()).toBe("unsupported");
  expect(fetchMock).not.toHaveBeenCalled();
});

it("resyncPush re-registers the saved token after re-pairing, and only when on", async () => {
  await resyncPush(pairing);
  expect(fetchMock).not.toHaveBeenCalled();
  N.getPermissionsAsync.mockResolvedValue({ status: "granted", canAskAgain: true } as never);
  await enablePush(pairing, "lan");
  fetchMock.mockClear();
  await resyncPush({ ...pairing, lan: "10.0.0.9" });
  expect(fetchMock.mock.calls[0][0]).toBe("http://10.0.0.9:47823/v1/push-token");
});

it("disablePush unregisters and clears the flag", async () => {
  N.getPermissionsAsync.mockResolvedValue({ status: "granted", canAskAgain: true } as never);
  await enablePush(pairing, "lan");
  fetchMock.mockClear();
  await disablePush(pairing, "lan");
  expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
  expect(await getPushStatus()).toBe("off");
});

const granted = () => N.getPermissionsAsync.mockResolvedValue({ status: "granted", canAskAgain: true } as never);
const urls = () => fetchMock.mock.calls.map((c) => `${c[1].method} ${c[0]}`);

it("enable with the PC unreachable is pending, then registered by resyncPush", async () => {
  granted();
  fetchMock.mockResolvedValue({ ok: false });
  const both = { ...pairing, tailscale: "100.64.0.5" };
  expect(await enablePush(both, "lan")).toBe("pending");
  expect(urls()).toEqual(["POST http://10.0.0.2:47823/v1/push-token", "POST http://100.64.0.5:47823/v1/push-token"]);
  expect(await getPushStatus()).toBe("pending");
  expect(await hasPendingPush()).toBe(true);
  fetchMock.mockResolvedValue({ ok: true });
  await resyncPush(both);
  expect(await getPushStatus()).toBe("on");
  expect(await hasPendingPush()).toBe(false);
});

it("enable falls back to the other address when the first refuses", async () => {
  granted();
  fetchMock.mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
  expect(await enablePush({ ...pairing, tailscale: "100.64.0.5" }, "lan")).toBe("on");
});

it("a token fetch failure or missing projectId is error and leaves nothing set", async () => {
  granted();
  N.getExpoPushTokenAsync.mockRejectedValue(new Error("no aps"));
  expect(await enablePush(pairing, "lan")).toBe("error");
  expect(await getPushStatus()).toBe("off");
  expect(fetchMock).not.toHaveBeenCalled();
});

it("disablePush falls back to the other address, and keeps a pending unregister that resync retries", async () => {
  granted();
  const both = { ...pairing, tailscale: "100.64.0.5" };
  await enablePush(both, "tailscale");
  fetchMock.mockClear();
  fetchMock.mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
  await disablePush(both, "tailscale");
  expect(urls()).toEqual(["DELETE http://100.64.0.5:47823/v1/push-token", "DELETE http://10.0.0.2:47823/v1/push-token"]);
  expect(await hasPendingPush()).toBe(false);

  await enablePush(both, "lan");
  fetchMock.mockClear();
  fetchMock.mockResolvedValue({ ok: false });
  await disablePush(both, "lan");
  expect(await getPushStatus()).toBe("off");
  expect(await hasPendingPush()).toBe(true);
  fetchMock.mockClear();
  fetchMock.mockResolvedValue({ ok: true });
  await resyncPush(both);
  expect(urls()).toEqual(["DELETE http://10.0.0.2:47823/v1/push-token"]);
  expect(await hasPendingPush()).toBe(false);
});

it("resyncPush refreshes a changed Expo token", async () => {
  granted();
  await enablePush(pairing, "lan");
  N.getExpoPushTokenAsync.mockResolvedValue({ data: "ExponentPushToken[y]", type: "expo" });
  fetchMock.mockClear();
  await resyncPush(pairing);
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ token: "ExponentPushToken[y]" });
});
