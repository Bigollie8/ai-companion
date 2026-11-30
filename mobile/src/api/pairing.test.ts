import { isCodeComplete, normalizeCode, pairWithCode, parsePairUrl, PairError } from "./pairing";

const res = (status: number, body?: unknown) =>
  ({ status, ok: status >= 200 && status < 300, json: async () => body }) as unknown as Response;

describe("parsePairUrl", () => {
  it("parses both addresses", () => {
    expect(
      parsePairUrl("aicompanion://pair?h=192.168.1.20&ts=100.64.0.5&p=47823&t=abc_-123&n=My%20PC"),
    ).toEqual({ lan: "192.168.1.20", tailscale: "100.64.0.5", port: 47823, token: "abc_-123", pcName: "My PC" });
  });
  it("allows a missing ts", () => {
    const p = parsePairUrl("aicompanion://pair?h=10.0.0.2&p=47823&t=tok&n=PC");
    expect(p?.tailscale).toBeNull();
    expect(p?.lan).toBe("10.0.0.2");
  });
  it("allows a missing h when ts is present", () => {
    expect(parsePairUrl("aicompanion://pair?ts=100.64.0.5&p=1&t=x&n=a")?.lan).toBeNull();
  });
  it("decodes n with unicode and symbols", () => {
    expect(parsePairUrl("aicompanion://pair?h=1.2.3.4&p=1&t=x&n=Ol%C3%AF%26Co%2B")?.pcName).toBe("Olï&Co+");
  });
  it("rejects other schemes, hosts, and missing fields", () => {
    expect(parsePairUrl("https://pair?h=1.2.3.4&p=1&t=x")).toBeNull();
    expect(parsePairUrl("aicompanion://other?h=1.2.3.4&p=1&t=x")).toBeNull();
    expect(parsePairUrl("aicompanion://pair?h=1.2.3.4&p=1")).toBeNull();
    expect(parsePairUrl("aicompanion://pair?h=1.2.3.4&t=x")).toBeNull();
    expect(parsePairUrl("aicompanion://pair?p=1&t=x")).toBeNull();
    expect(parsePairUrl("aicompanion://pair?h=1.2.3.4&p=abc&t=x")).toBeNull();
    expect(parsePairUrl("garbage")).toBeNull();
  });
});

describe("pairing codes", () => {
  it("normalizes", () => {
    expect(normalizeCode("k7qm-4xpa")).toBe("K7QM4XPA");
    expect(normalizeCode(" k7qm 4xpa ")).toBe("K7QM4XPA");
  });
  it("checks completeness", () => {
    expect(isCodeComplete("K7QM-4XPA")).toBe(true);
    expect(isCodeComplete("K7QM-4XP")).toBe(false);
    expect(isCodeComplete("K7QM-4XPO")).toBe(false);
    expect(isCodeComplete("K7QM-4XP0")).toBe(false);
  });
});

describe("pairWithCode", () => {
  const body = { token: "t", lan: "10.0.0.2", tailscale: null, port: 47823, pcName: "PC" };
  it("posts the normalized code and returns the pairing", async () => {
    const f = jest.fn().mockResolvedValue(res(200, body));
    await expect(pairWithCode("10.0.0.2", 47823, "k7qm-4xpa", f)).resolves.toEqual(body);
    expect(f.mock.calls[0][0]).toBe("http://10.0.0.2:47823/v1/pair");
    expect(f.mock.calls[0][1].method).toBe("POST");
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ code: "K7QM4XPA" });
  });
  it("maps 401, 429 and network failures", async () => {
    await expect(pairWithCode("h", 1, "K7QM4XPA", jest.fn().mockResolvedValue(res(401)))).rejects.toMatchObject({ code: "bad-code" });
    await expect(pairWithCode("h", 1, "K7QM4XPA", jest.fn().mockResolvedValue(res(429)))).rejects.toMatchObject({ code: "locked" });
    const err = await pairWithCode("h", 1, "K7QM4XPA", jest.fn().mockRejectedValue(new Error("net"))).catch((e) => e);
    expect(err).toBeInstanceOf(PairError);
    expect(err.code).toBe("unreachable");
  });
  it("aborts a hung request and reports unreachable", async () => {
    const f = jest.fn((_u: string, init: RequestInit) =>
      new Promise<Response>((_r, rej) => init.signal!.addEventListener("abort", () => rej(new Error("aborted")))),
    );
    await expect(pairWithCode("h", 1, "K7QM4XPA", f as unknown as typeof fetch, 20)).rejects.toMatchObject({ code: "unreachable" });
  });
  it("rejects malformed 200 bodies as unreachable", async () => {
    const bad: unknown[] = [
      null,
      {},
      { ...body, token: 5 },
      { ...body, token: "" },
      { ...body, port: "47823" },
      { ...body, lan: null, tailscale: null },
    ];
    for (const b of bad) {
      await expect(pairWithCode("h", 1, "K7QM4XPA", jest.fn().mockResolvedValue(res(200, b)))).rejects.toMatchObject({ code: "unreachable" });
    }
    const notJson = { status: 200, ok: true, json: async () => { throw new Error("x"); } } as unknown as Response;
    await expect(pairWithCode("h", 1, "K7QM4XPA", jest.fn().mockResolvedValue(notJson))).rejects.toMatchObject({ code: "unreachable" });
  });
  it("accepts a tailscale-only body", async () => {
    const b = { ...body, lan: null, tailscale: "100.64.0.5" };
    await expect(pairWithCode("h", 1, "K7QM4XPA", jest.fn().mockResolvedValue(res(200, b)))).resolves.toEqual(b);
  });
});
