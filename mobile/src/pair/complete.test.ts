import { completePairing, MSG } from "./complete";
import type { Pairing } from "../api/types";

const p: Pairing = { lan: "10.0.0.2", tailscale: null, port: 47823, token: "t", pcName: "PC" };
const fresh = { kind: "fresh" } as never;

function deps(results: unknown[], trustedByPc: boolean) {
  const verify = jest.fn();
  for (const r of results) verify.mockResolvedValueOnce(r);
  const save = jest.fn().mockResolvedValue(undefined);
  return { verify, save, trustedByPc };
}

it("does not save when verification is unauthorized (either flow)", async () => {
  for (const trusted of [false, true]) {
    const d = deps([{ kind: "unauthorized" }], trusted);
    await expect(completePairing(p, d)).resolves.toEqual({ ok: false, message: MSG.badCode });
    expect(d.save).not.toHaveBeenCalled();
  }
});

it("scan flow: unreachable aborts without saving", async () => {
  const d = deps([{ kind: "unreachable" }], false);
  await expect(completePairing(p, d)).resolves.toEqual({ ok: false, message: MSG.unreachable });
  expect(d.save).not.toHaveBeenCalled();
  expect(d.verify).toHaveBeenCalledTimes(1);
});

it("code flow: retries once after unreachable, then saves anyway", async () => {
  const d = deps([{ kind: "unreachable" }, { kind: "unreachable" }], true);
  await expect(completePairing(p, d)).resolves.toEqual({ ok: true });
  expect(d.verify).toHaveBeenCalledTimes(2);
  expect(d.save).toHaveBeenCalledWith(p);
});

it("code flow: unauthorized on the retry still aborts", async () => {
  const d = deps([{ kind: "unreachable" }, { kind: "unauthorized" }], true);
  await expect(completePairing(p, d)).resolves.toEqual({ ok: false, message: MSG.badCode });
  expect(d.save).not.toHaveBeenCalled();
});

it("saves after a fresh verify", async () => {
  const d = deps([fresh], false);
  await expect(completePairing(p, d)).resolves.toEqual({ ok: true });
});

it("reports a storage failure distinctly, and a throwing verify as unreachable", async () => {
  const d = deps([fresh], false);
  d.save.mockRejectedValue(new Error("keychain"));
  await expect(completePairing(p, d)).resolves.toEqual({ ok: false, message: MSG.saveFailed });
  const e = { verify: jest.fn().mockRejectedValue(new Error("x")), save: jest.fn(), trustedByPc: false };
  await expect(completePairing(p, e)).resolves.toEqual({ ok: false, message: MSG.unreachable });
});
