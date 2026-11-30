import { baseUrl } from "./pairing";
import type { MobileSummary, Pairing } from "./types";

export type Via = "lan" | "tailscale";

export type FetchResult =
  | { kind: "fresh"; summary: MobileSummary; etag: string; via: Via }
  | { kind: "unchanged"; via: Via }
  | { kind: "unauthorized" }
  | { kind: "unreachable" };

export interface FetchOpts {
  etag?: string;
  prefer: Via;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function hostFor(p: Pairing, via: Via): string | null {
  return via === "lan" ? p.lan : p.tailscale;
}

async function timedFetch(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSummary(p: Pairing, opts: FetchOpts): Promise<FetchResult> {
  const { etag, prefer, fetchImpl = fetch, timeoutMs = 4000 } = opts;
  const order: Via[] = prefer === "lan" ? ["lan", "tailscale"] : ["tailscale", "lan"];
  const headers: Record<string, string> = { Authorization: `Bearer ${p.token}` };
  if (etag) headers["If-None-Match"] = etag;
  for (const via of order) {
    const host = hostFor(p, via);
    if (!host) continue;
    try {
      const res = await timedFetch(fetchImpl, `${baseUrl(host, p.port)}/v1/summary`, { headers }, timeoutMs);
      if (res.status === 401) return { kind: "unauthorized" };
      if (res.status === 304) return { kind: "unchanged", via };
      if (res.ok) {
        const summary = (await res.json()) as MobileSummary;
        return { kind: "fresh", summary, etag: res.headers.get("ETag") ?? "", via };
      }
    } catch {
      // try the other address
    }
  }
  return { kind: "unreachable" };
}

async function pushToken(
  method: "POST" | "DELETE",
  p: Pairing,
  via: Via,
  token: string,
  fetchImpl: typeof fetch,
  timeoutMs = 4000,
): Promise<boolean> {
  const host = hostFor(p, via);
  if (!host) return false;
  try {
    const res = await timedFetch(
      fetchImpl,
      `${baseUrl(host, p.port)}/v1/push-token`,
      {
        method,
        headers: { Authorization: `Bearer ${p.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      },
      timeoutMs,
    );
    return res.ok;
  } catch {
    return false;
  }
}

export const registerPushToken = (p: Pairing, via: Via, token: string, fetchImpl: typeof fetch = fetch) =>
  pushToken("POST", p, via, token, fetchImpl);

export const unregisterPushToken = (p: Pairing, via: Via, token: string, fetchImpl: typeof fetch = fetch) =>
  pushToken("DELETE", p, via, token, fetchImpl);
