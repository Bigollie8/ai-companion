import type { FetchResult, Via } from "../api/client";
import type { MobileSummary } from "../api/types";

export type Conn = {
  status: "unpaired" | "connecting" | "live" | "stale" | "rejected";
  summary: MobileSummary | null;
  etag?: string;
  via: Via;
  lastOkAt: number | null;
  failures: number;
};

export function initial(paired: boolean, cached: MobileSummary | null, cachedAt: number | null = null, via: Via = "lan"): Conn {
  return {
    status: paired ? "connecting" : "unpaired",
    summary: cached,
    via,
    lastOkAt: cached ? cachedAt : null,
    failures: 0,
  };
}

export function reduce(c: Conn, r: FetchResult, now: number): Conn {
  switch (r.kind) {
    case "fresh":
      return { ...c, status: "live", summary: r.summary, etag: r.etag, via: r.via, lastOkAt: now, failures: 0 };
    case "unchanged":
      return { ...c, status: "live", via: r.via, lastOkAt: now, failures: 0 };
    case "unauthorized":
      return { ...c, status: "rejected" };
    case "unreachable":
      return { ...c, status: "stale", failures: c.failures + 1 };
  }
}

export function nextDelay(c: Conn): number {
  switch (c.status) {
    case "live":
      return 5000;
    case "rejected":
    case "unpaired":
      return Infinity;
    default:
      // connecting / stale: back off from 5 s up to 60 s.
      return Math.min(5000 * 2 ** Math.max(c.failures - 1, 0), 60000);
  }
}

export function staleForMs(c: Conn, now: number): number | null {
  return c.status === "stale" && c.lastOkAt !== null ? now - c.lastOkAt : null;
}
