import { Platform } from "react-native";

export type FoundPc = { name: string; host: string; port: number };

type ZeroService = { name: string; port: number; addresses?: string[]; txt?: Record<string, string> };

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Maps a resolved Bonjour service to a PC we can reach; null when it has no IPv4 address. */
export function toFoundPc(service: ZeroService): FoundPc | null {
  const v4 = (service.addresses ?? []).filter((a) => IPV4.test(a));
  // Prefer ordinary home-network ranges over virtual adapters (VirtualBox 192.168.56.x, WSL/Docker 172.16/12).
  const rank = (a: string) => (a.startsWith("192.168.56.") ? 3 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 2 : 0);
  const host = [...v4].sort((a, b) => rank(a) - rank(b))[0];
  if (!host) return null;
  return { name: service.txt?.name || service.name, host, port: service.port };
}

/** Scans for `_aicompanion._tcp` PCs and reports the current list on every change. Returns a stopper. No-op on web. */
export function startDiscovery(onChange: (pcs: FoundPc[]) => void): () => void {
  if (Platform.OS === "web") return () => {};
  let stopped = false;
  const found = new Map<string, FoundPc>();
  const emit = () => {
    if (!stopped) onChange([...found.values()]);
  };
  let zc: InstanceType<typeof import("react-native-zeroconf").default> | null = null;
  try {
    // Lazy so the web bundle never evaluates the native module.
    const Zeroconf = require("react-native-zeroconf").default as typeof import("react-native-zeroconf").default;
    zc = new Zeroconf();
    zc.on("resolved", (s) => {
      const pc = toFoundPc(s);
      if (pc) {
        found.set(s.name, pc);
        emit();
      }
    });
    zc.on("remove", (name) => {
      if (found.delete(name)) emit();
    });
    zc.on("error", () => {});
    zc.scan("aicompanion", "tcp", "local.");
  } catch {
    // discovery is a convenience; the manual address still works
  }
  return () => {
    stopped = true;
    const z = zc;
    for (const step of [() => z?.removeDeviceListeners(), () => z?.stop(), () => z?.removeAllListeners()]) {
      try {
        step();
      } catch {
        // ignore
      }
    }
  };
}
