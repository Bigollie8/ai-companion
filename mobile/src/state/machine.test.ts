import { initial, nextDelay, reduce, staleForMs } from "./machine";
import type { MobileSummary } from "../api/types";

const s1 = { id: 1 } as unknown as MobileSummary;
const s2 = { id: 2 } as unknown as MobileSummary;

describe("connection machine", () => {
  it("fresh result makes live and resets failures", () => {
    const c = { ...initial(true, null), status: "stale" as const, failures: 3 };
    const n = reduce(c, { kind: "fresh", summary: s1, etag: "e1", via: "tailscale" }, 1000);
    expect(n).toMatchObject({ status: "live", summary: s1, etag: "e1", failures: 0, lastOkAt: 1000 });
    expect(nextDelay(n)).toBe(5000);
  });

  it("unreachable keeps cache", () => {
    const c = initial(true, s1);
    const n = reduce(c, { kind: "unreachable" }, 2000);
    expect(n.status).toBe("stale");
    expect(n.summary).toBe(s1);
    expect(n.failures).toBe(1);
  });

  it("401 moves to rejected", () => {
    const n = reduce(initial(true, s1), { kind: "unauthorized" }, 2000);
    expect(n.status).toBe("rejected");
    expect(n.summary).toBe(s1);
    expect(nextDelay(n)).toBe(Infinity);
  });

  it("unchanged keeps summary and refreshes lastOkAt", () => {
    let c = reduce(initial(true, null), { kind: "fresh", summary: s2, etag: "e", via: "lan" }, 1000);
    c = reduce(c, { kind: "unreachable" }, 2000);
    const n = reduce(c, { kind: "unchanged", via: "lan" }, 3000);
    expect(n).toMatchObject({ status: "live", summary: s2, etag: "e", lastOkAt: 3000, failures: 0 });
  });

  it("backoff caps at 60 s", () => {
    let c = initial(true, null);
    const delays: number[] = [];
    for (let i = 0; i < 8; i++) {
      c = reduce(c, { kind: "unreachable" }, i);
      delays.push(nextDelay(c));
    }
    expect(delays).toEqual([5000, 10000, 20000, 40000, 60000, 60000, 60000, 60000]);
  });

  it("via follows the address that worked", () => {
    let c = initial(true, null);
    c = reduce(c, { kind: "fresh", summary: s1, etag: "a", via: "tailscale" }, 1);
    expect(c.via).toBe("tailscale");
    c = reduce(c, { kind: "unchanged", via: "lan" }, 2);
    expect(c.via).toBe("lan");
  });

  it("unpaired never polls; staleForMs only when stale", () => {
    expect(nextDelay(initial(false, null))).toBe(Infinity);
    let c = reduce(initial(true, null), { kind: "fresh", summary: s1, etag: "a", via: "lan" }, 1000);
    expect(staleForMs(c, 5000)).toBeNull();
    c = reduce(c, { kind: "unreachable" }, 5000);
    expect(staleForMs(c, 9000)).toBe(8000);
  });
});

describe("cached start", () => {
  it("initial carries the cache age so staleness is measurable from a cold start", () => {
    let c = initial(true, s1, 1000);
    expect(c.lastOkAt).toBe(1000);
    c = reduce(c, { kind: "unreachable" }, 4000);
    expect(staleForMs(c, 4000)).toBe(3000);
  });

  it("no cache means no age", () => {
    expect(initial(true, null, 1000).lastOkAt).toBeNull();
  });

  it("initial starts from the persisted address", () => {
    expect(initial(true, null, null, "tailscale").via).toBe("tailscale");
    expect(initial(true, null).via).toBe("lan");
  });
});
