import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { registerPushToken, unregisterPushToken, type Via } from "../api/client";
import type { Pairing } from "../api/types";

export type PushResult = "on" | "pending" | "denied" | "unsupported" | "error";
/** "pending": alerts are on but the PC has not accepted the token yet. */
export type PushStatus = "off" | PushResult;

const FLAG_KEY = "push.enabled";
const TOKEN_KEY = "push.token";
const PENDING_REG_KEY = "push.pendingRegister";
/** Token the PC may still hold after the user turned alerts off. */
const PENDING_UNREG_KEY = "push.pendingUnregister";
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

const order = (via: Via | null): Via[] => (via === "tailscale" ? ["tailscale", "lan"] : ["lan", "tailscale"]);

async function registerAny(pairing: Pairing, via: Via | null, token: string): Promise<boolean> {
  for (const v of order(via)) if (await registerPushToken(pairing, v, token)) return true;
  return false;
}

async function unregisterAny(pairing: Pairing, via: Via | null, token: string): Promise<boolean> {
  for (const v of order(via)) if (await unregisterPushToken(pairing, v, token)) return true;
  return false;
}

async function fetchToken(): Promise<string> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!projectId) throw new Error("missing EAS projectId");
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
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
  if ((await read(FLAG_KEY)) !== "1") return "off";
  return (await read(PENDING_REG_KEY)) === "1" ? "pending" : "on";
}

/** True when the PC still needs a register or unregister call that failed earlier. */
export async function hasPendingPush(): Promise<boolean> {
  return (await read(PENDING_REG_KEY)) === "1" || (await read(PENDING_UNREG_KEY)) !== null;
}

/** Ask for permission, get the Expo push token, register it with the PC and remember the choice. */
export async function enablePush(pairing: Pairing, via: Via): Promise<PushResult> {
  if (!supported()) return "unsupported";
  try {
    let perm = await Notifications.getPermissionsAsync();
    if (perm.status !== "granted" && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    if (perm.status !== "granted") return "denied";
    const token = await fetchToken();
    await write(TOKEN_KEY, token);
    await write(FLAG_KEY, "1");
    await write(PENDING_UNREG_KEY, null);
    if (await registerAny(pairing, via, token)) {
      await write(PENDING_REG_KEY, null);
      return "on";
    }
    await write(PENDING_REG_KEY, "1"); // resyncPush retries once the PC answers
    return "pending";
  } catch {
    await write(FLAG_KEY, null);
    await write(TOKEN_KEY, null);
    await write(PENDING_REG_KEY, null);
    return "error";
  }
}

/** Turn alerts off. If the PC cannot be reached, remember to unregister later. */
export async function disablePush(pairing: Pairing, via: Via | null): Promise<void> {
  const token = await read(TOKEN_KEY);
  await write(FLAG_KEY, null);
  await write(TOKEN_KEY, null);
  await write(PENDING_REG_KEY, null);
  if (token && !(await unregisterAny(pairing, via, token))) await write(PENDING_UNREG_KEY, token);
}

/** After a restart, re-pair or reconnect: finish any pending unregister, then register the current token. */
export async function resyncPush(pairing: Pairing, via: Via | null = null): Promise<void> {
  const stale = await read(PENDING_UNREG_KEY);
  if (stale && (await unregisterAny(pairing, via, stale))) await write(PENDING_UNREG_KEY, null);
  if ((await read(FLAG_KEY)) !== "1") return;
  let token = await read(TOKEN_KEY);
  try {
    const fresh = await fetchToken(); // the Expo token can change; keep the PC in step
    if (fresh !== token) {
      token = fresh;
      await write(TOKEN_KEY, fresh);
    }
  } catch {
    // keep the saved token
  }
  if (!token) return;
  await write(PENDING_REG_KEY, (await registerAny(pairing, via, token)) ? null : "1");
}

/** On unpair: remove the token from the PC (best effort); the saved choice stays for a later re-pair. */
export async function unregisterOnUnpair(pairing: Pairing, via: Via | null = null): Promise<void> {
  const token = await read(TOKEN_KEY);
  if (token) await unregisterAny(pairing, via, token);
}
