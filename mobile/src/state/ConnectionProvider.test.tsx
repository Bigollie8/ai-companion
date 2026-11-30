import React from "react";
import { act, render } from "@testing-library/react-native";
import { ConnectionProvider, useConnection } from "./ConnectionProvider";
import { fetchSummary } from "../api/client";
import { saveCache, saveVia, loadVia } from "./store";
import type { MobileSummary, Pairing } from "../api/types";

jest.mock("../api/client", () => ({ fetchSummary: jest.fn() }));
jest.mock("../push/register", () => ({ resyncPush: jest.fn(async () => {}), hasPendingPush: jest.fn(async () => false), unregisterOnUnpair: jest.fn(async () => {}) }));
jest.mock("./store", () => ({
  loadPairing: jest.fn(async () => null),
  loadCache: jest.fn(async () => null),
  savePairing: jest.fn(async () => {}),
  clearPairing: jest.fn(async () => {}),
  saveCache: jest.fn(async () => {}),
  loadVia: jest.fn(async () => "lan"),
  saveVia: jest.fn(async () => {}),
  clearVia: jest.fn(),
}));

const pairing: Pairing = { lan: "10.0.0.2", tailscale: null, port: 47823, token: "t", pcName: "PC" };
const summary = { id: 1 } as unknown as MobileSummary;

let ctx: ReturnType<typeof useConnection>;
function Probe() {
  ctx = useConnection();
  return null;
}

it("a refresh resolving after unpair leaves status unpaired and does not save the cache", async () => {
  let resolve!: (r: unknown) => void;
  (fetchSummary as jest.Mock).mockImplementation(() => new Promise((r) => (resolve = r)));
  await render(
    <ConnectionProvider>
      <Probe />
    </ConnectionProvider>,
  );
  await act(async () => {});
  await act(async () => {
    await ctx.pair(pairing);
  });
  let pending!: Promise<void>;
  await act(async () => {
    pending = ctx.refresh();
  });
  expect(fetchSummary).toHaveBeenCalledTimes(1);
  await act(async () => {
    await ctx.unpair();
  });
  await act(async () => {
    resolve({ kind: "fresh", summary, etag: "e", via: "lan" });
    await pending;
  });
  expect(ctx.conn.status).toBe("unpaired");
  expect(ctx.conn.summary).toBeNull();
  expect(saveCache).not.toHaveBeenCalled();
});

it("starts from the last address that worked and saves a change of address", async () => {
  (fetchSummary as jest.Mock).mockReset();
  (saveVia as jest.Mock).mockClear();
  (loadVia as jest.Mock).mockResolvedValueOnce("tailscale");
  const store = jest.requireMock("./store");
  store.loadPairing.mockResolvedValueOnce(pairing);
  (fetchSummary as jest.Mock).mockResolvedValue({ kind: "fresh", summary, etag: "e", via: "lan" });
  await render(
    <ConnectionProvider>
      <Probe />
    </ConnectionProvider>,
  );
  await act(async () => {});
  await act(async () => {
    await ctx.refresh();
  });
  expect((fetchSummary as jest.Mock).mock.calls[0][1].prefer).toBe("tailscale");
  expect(saveVia).toHaveBeenCalledWith("lan");
});
