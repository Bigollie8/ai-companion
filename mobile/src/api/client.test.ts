import { fetchSummary, registerPushToken, unregisterPushToken } from "./client";
import type { Pairing } from "./types";

const p: Pairing = { lan: "192.168.1.20", tailscale: "100.64.0.5", port: 47823, token: "tok", pcName: "PC" };
const res = (status: number, body?: unknown, etag?: string) =>
  ({
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (k: string) => (k.toLowerCase() === "etag" ? (etag ?? null) : null) },
    json: async () => body,
  }) as unknown as Response;
const summary = { v: 1 };

describe("fetchSummary", () => {
  it("sends bearer and If-None-Match and returns fresh", async () => {
    const f = jest.fn().mockResolvedValue(res(200, summary, '"e1"'));
    const r = await fetchSummary(p, { etag: '"e0"', prefer: "lan", fetchImpl: f });
    expect(r).toEqual({ kind: "fresh", summary, etag: '"e1"', via: "lan" });
    expect(f.mock.calls[0][0]).toBe("http://192.168.1.20:47823/v1/summary");
    const h = f.mock.calls[0][1].headers;
    expect(h.Authorization).toBe("Bearer tok");
    expect(h["If-None-Match"]).toBe('"e0"');
  });
  it("returns unchanged on 304", async () => {
    const f = jest.fn().mockResolvedValue(res(304));
    expect(await fetchSummary(p, { etag: "x", prefer: "tailscale", fetchImpl: f })).toEqual({ kind: "unchanged", via: "tailscale" });
    expect(f.mock.calls[0][0]).toContain("100.64.0.5");
  });
  it("falls back to the other address", async () => {
    const f = jest.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(res(200, summary, '"e"'));
    const r = await fetchSummary(p, { prefer: "lan", fetchImpl: f });
    expect(r).toMatchObject({ kind: "fresh", via: "tailscale" });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("skips null addresses", async () => {
    const f = jest.fn().mockRejectedValue(new Error("x"));
    expect(await fetchSummary({ ...p, tailscale: null }, { prefer: "tailscale", fetchImpl: f })).toEqual({ kind: "unreachable" });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("returns unauthorized on 401 without trying the second address", async () => {
    const f = jest.fn().mockResolvedValue(res(401));
    expect(await fetchSummary(p, { prefer: "lan", fetchImpl: f })).toEqual({ kind: "unauthorized" });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("is unreachable on 503 or when both fail", async () => {
    expect(await fetchSummary(p, { prefer: "lan", fetchImpl: jest.fn().mockResolvedValue(res(503)) })).toEqual({ kind: "unreachable" });
    expect(await fetchSummary(p, { prefer: "lan", fetchImpl: jest.fn().mockRejectedValue(new Error("x")) })).toEqual({ kind: "unreachable" });
  });
  it("times out a hanging request", async () => {
    const f = jest.fn((_u: string, init: RequestInit) =>
      new Promise<Response>((_, rej) => init.signal!.addEventListener("abort", () => rej(new Error("abort")))));
    expect(await fetchSummary({ ...p, tailscale: null }, { prefer: "lan", fetchImpl: f as never, timeoutMs: 20 })).toEqual({ kind: "unreachable" });
  });
});

describe("push token", () => {
  it("POSTs and DELETEs the token", async () => {
    const f = jest.fn().mockResolvedValue(res(204));
    await registerPushToken(p, "lan", "ExponentPushToken[x]", f);
    await unregisterPushToken(p, "tailscale", "ExponentPushToken[x]", f);
    expect(f.mock.calls[0][1].method).toBe("POST");
    expect(f.mock.calls[1][1].method).toBe("DELETE");
    expect(f.mock.calls[1][0]).toBe("http://100.64.0.5:47823/v1/push-token");
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ token: "ExponentPushToken[x]" });
    expect(f.mock.calls[0][1].headers.Authorization).toBe("Bearer tok");
  });
});
