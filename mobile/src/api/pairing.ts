import type { Pairing } from "./types";

export type PairErrorCode = "bad-code" | "locked" | "unreachable";

export class PairError extends Error {
  constructor(public code: PairErrorCode) {
    super(code);
    this.name = "PairError";
  }
}

const PREFIX = "aicompanion://pair?";
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;

export function baseUrl(host: string, port: number): string {
  return `http://${host.includes(":") ? `[${host}]` : host}:${port}`;
}

function decode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

export function parsePairUrl(url: string): Pairing | null {
  if (!url.startsWith(PREFIX)) return null;
  const q: Record<string, string> = {};
  for (const part of url.slice(PREFIX.length).split("&")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const v = decode(part.slice(i + 1));
    if (v === null) return null;
    q[part.slice(0, i)] = v;
  }
  const port = /^\d+$/.test(q.p ?? "") ? Number(q.p) : NaN;
  if (!q.t || !(port > 0 && port < 65536) || (!q.h && !q.ts)) return null;
  return { lan: q.h || null, tailscale: q.ts || null, port, token: q.t, pcName: q.n ?? "" };
}

export function normalizeCode(s: string): string {
  return s.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

export function isCodeComplete(s: string): boolean {
  return CODE_RE.test(normalizeCode(s));
}

export async function pairWithCode(
  host: string,
  port: number,
  code: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 6000,
): Promise<Pairing> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let res: Response;
  let b: unknown;
  try {
    res = await fetchImpl(`${baseUrl(host, port)}/v1/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: normalizeCode(code) }),
      signal: ctl.signal,
    });
    if (res.status === 401) throw new PairError("bad-code");
    if (res.status === 429) throw new PairError("locked");
    if (!res.ok) throw new PairError("unreachable");
    b = await res.json();
  } catch (e) {
    if (e instanceof PairError) throw e;
    throw new PairError("unreachable");
  } finally {
    clearTimeout(timer);
  }
  const o = b as Partial<Record<keyof Pairing, unknown>> | null;
  const str = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
  const lan = str(o?.lan);
  const tailscale = str(o?.tailscale);
  if (
    !o ||
    typeof o.token !== "string" ||
    o.token === "" ||
    typeof o.port !== "number" ||
    !Number.isInteger(o.port) ||
    o.port <= 0 ||
    o.port >= 65536 ||
    (!lan && !tailscale)
  ) {
    throw new PairError("unreachable");
  }
  return { lan, tailscale, port: o.port, token: o.token, pcName: typeof o.pcName === "string" ? o.pcName : "" };
}
