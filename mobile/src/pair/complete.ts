import type { FetchResult } from "../api/client";
import type { Pairing } from "../api/types";

export const MSG = {
  badCode: "That code didn't work. Check it hasn't expired.",
  locked: "Too many tries. Wait 10 minutes.",
  unreachable: "Can't reach that PC. Is phone access on, and are you on the same network or Tailscale?",
  notOurs: "That isn't an AI Companion pairing code.",
  rejected: "This PC reset its pairing. Pair again.",
  webScan: "Scanning works in the iPhone app. Enter the code instead.",
  saveFailed: "Couldn't save the pairing on this phone. Try again.",
} as const;

export type CompleteResult = { ok: true } | { ok: false; message: string };

type Deps = {
  verify(p: Pairing): Promise<FetchResult>;
  save(p: Pairing): Promise<void>;
  /**
   * The code flow: the PC already answered and issued this token, and the code is now used up,
   * so a verify that stays unreachable still saves the pairing instead of stranding the user.
   */
  trustedByPc: boolean;
};

/** Verify a pairing, then save it. Never saves after `unauthorized`. */
export async function completePairing(p: Pairing, { verify, save, trustedByPc }: Deps): Promise<CompleteResult> {
  const attempt = async (): Promise<FetchResult["kind"]> => {
    try {
      return (await verify(p)).kind;
    } catch {
      return "unreachable";
    }
  };
  let kind = await attempt();
  if (kind === "unreachable" && trustedByPc) kind = await attempt();
  if (kind === "unauthorized") return { ok: false, message: MSG.badCode };
  if (kind === "unreachable" && !trustedByPc) return { ok: false, message: MSG.unreachable };
  try {
    await save(p);
  } catch {
    return { ok: false, message: MSG.saveFailed };
  }
  return { ok: true };
}
