import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { File, Paths } from "expo-file-system";
import type { MobileSummary, Pairing } from "../api/types";

const PAIRING_KEY = "pairing";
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
}

const cacheFile = () => new File(Paths.document, CACHE_NAME);

export async function loadCache(): Promise<MobileSummary | null> {
  try {
    if (web()) {
      const raw = localStorage.getItem(CACHE_NAME);
      return raw ? (JSON.parse(raw) as MobileSummary) : null;
    }
    const f = cacheFile();
    return f.exists ? (JSON.parse(await f.text()) as MobileSummary) : null;
  } catch {
    return null;
  }
}

export async function saveCache(s: MobileSummary): Promise<void> {
  try {
    const raw = JSON.stringify(s);
    if (web()) {
      localStorage.setItem(CACHE_NAME, raw);
      return;
    }
    const f = cacheFile();
    if (!f.exists) f.create();
    f.write(raw);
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
