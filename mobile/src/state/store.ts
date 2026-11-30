import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { File, Paths } from "expo-file-system";
import type { Via } from "../api/client";
import type { MobileSummary, Pairing } from "../api/types";

const PAIRING_KEY = "pairing";
const VIA_KEY = "via";
const CACHE_NAME = "summary.json";
const web = () => Platform.OS === "web";

// secure-store and file-system do not work on web; localStorage stands in there.
export async function loadPairing(): Promise<Pairing | null> {
  try {
    const raw = web() ? localStorage.getItem(PAIRING_KEY) : await SecureStore.getItemAsync(PAIRING_KEY);
    return raw ? (JSON.parse(raw) as Pairing) : null;
  } catch {
    return null;
  }
}

export async function savePairing(p: Pairing): Promise<void> {
  const raw = JSON.stringify(p);
  if (web()) localStorage.setItem(PAIRING_KEY, raw);
  else await SecureStore.setItemAsync(PAIRING_KEY, raw);
}

export async function clearPairing(): Promise<void> {
  if (web()) localStorage.removeItem(PAIRING_KEY);
  else await SecureStore.deleteItemAsync(PAIRING_KEY);
  clearCache();
  clearVia();
}

/** The address that last answered, so a cold start away from home does not send the token to the LAN IP first. */
export async function loadVia(): Promise<Via> {
  try {
    const v = web() ? localStorage.getItem(VIA_KEY) : await SecureStore.getItemAsync(VIA_KEY);
    return v === "tailscale" ? "tailscale" : "lan";
  } catch {
    return "lan";
  }
}

export async function saveVia(via: Via): Promise<void> {
  try {
    if (web()) localStorage.setItem(VIA_KEY, via);
    else await SecureStore.setItemAsync(VIA_KEY, via);
  } catch {
    // best-effort
  }
}

export function clearVia(): void {
  try {
    if (web()) localStorage.removeItem(VIA_KEY);
    else void SecureStore.deleteItemAsync(VIA_KEY).catch(() => {});
  } catch {
    // ignore
  }
}

const cacheFile = () => new File(Paths.document, CACHE_NAME);

export interface CachedSummary {
  summary: MobileSummary;
  /** When the summary was last fetched from the PC (epoch ms). */
  savedAt: number;
}

function parseCache(raw: string | null): CachedSummary | null {
  if (!raw) return null;
  const v = JSON.parse(raw);
  if (v && typeof v === "object" && "summary" in v && typeof v.savedAt === "number") return v as CachedSummary;
  return null; // unknown or legacy shape: treat as no cache
}

export async function loadCache(): Promise<CachedSummary | null> {
  try {
    if (web()) return parseCache(localStorage.getItem(CACHE_NAME));
    const f = cacheFile();
    return f.exists ? parseCache(await f.text()) : null;
  } catch {
    return null;
  }
}

export async function saveCache(s: MobileSummary, savedAt: number = Date.now()): Promise<void> {
  try {
    const raw = JSON.stringify({ savedAt, summary: s } satisfies CachedSummary);
    if (web()) {
      localStorage.setItem(CACHE_NAME, raw);
      return;
    }
    const f = cacheFile();
    if (!f.exists) f.create();
    await f.write(raw);
  } catch {
    // cache is best-effort
  }
}

function clearCache(): void {
  try {
    if (web()) localStorage.removeItem(CACHE_NAME);
    else if (cacheFile().exists) cacheFile().delete();
  } catch {
    // ignore
  }
}
