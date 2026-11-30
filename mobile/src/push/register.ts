import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { registerPushToken, unregisterPushToken, type Via } from "../api/client";
import type { Pairing } from "../api/types";

export type PushResult = "on" | "denied" | "unsupported";
export type PushStatus = "on" | "off" | PushResult;

const FLAG_KEY = "push.enabled";
const TOKEN_KEY = "push.token";
const web = () => Platform.OS === "web";

async function read(key: string): Promise<string | null> {
  try {
    return web() ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function write(key: string, value: string | null): Promise<void> {
  try {
    if (web()) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } else if (value === null) await SecureStore.deleteItemAsync(key);
    else await SecureStore.setItemAsync(key, value);
  } catch {
    // storage is best-effort
  }
}

/** Push needs a real iPhone build; web and simulators cannot receive it. */
const supported = () => !web() && Device.isDevice;

/** Alerts show as a banner with sound while the app is open; no badge. */
export function configureForegroundAlerts(): void {
  if (web()) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/** What the Settings switch should show. */
export async function getPushStatus(): Promise<PushStatus> {
  if (!supported()) return "unsupported";
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (perm.status === "denied") return "denied";
  } catch {
    return "unsupported";
  }
  return (await read(FLAG_KEY)) === "1" ? "on" : "off";
}

/** Ask for permission, get the Expo push token, register it with the PC and remember the choice. */
export async function enablePush(pairing: Pairing, via: Via): Promise<PushResult> {
  if (!supported()) return "unsupported";
  try {
    let perm = await Notifications.getPermissionsAsync();
    if (perm.status !== "granted" && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    if (perm.status !== "granted") return "denied";

    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await write(TOKEN_KEY, token);
    await write(FLAG_KEY, "1");
    await registerPushToken(pairing, via, token); // if the PC is unreachable, resyncPush retries later
    return "on";
  } catch {
    return "unsupported";
  }
}

/** Turn alerts off: tell the PC (best effort) and forget the token. */
export async function disablePush(pairing: Pairing, via: Via): Promise<void> {
  const token = await read(TOKEN_KEY);
  await write(FLAG_KEY, null);
  await write(TOKEN_KEY, null);
  if (token) await unregisterPushToken(pairing, via, token);
}

const order = (via: Via | null): Via[] => (via === "tailscale" ? ["tailscale", "lan"] : ["lan", "tailscale"]);

/** After a restart or re-pair: register the saved token again if alerts are on. */
export async function resyncPush(pairing: Pairing, via: Via | null = null): Promise<void> {
  if ((await read(FLAG_KEY)) !== "1") return;
  const token = await read(TOKEN_KEY);
  if (!token) return;
  for (const v of order(via)) if (await registerPushToken(pairing, v, token)) return;
}

/** On unpair: remove the token from the PC (best effort); the saved choice stays for a later re-pair. */
export async function unregisterOnUnpair(pairing: Pairing, via: Via | null = null): Promise<void> {
  const token = await read(TOKEN_KEY);
  if (!token) return;
  for (const v of order(via)) if (await unregisterPushToken(pairing, v, token)) return;
}
