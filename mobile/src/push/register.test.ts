import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { disablePush, enablePush, getPushStatus, resyncPush } from "./register";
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
