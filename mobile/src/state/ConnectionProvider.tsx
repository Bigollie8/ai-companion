import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { fetchSummary } from "../api/client";
import type { Pairing } from "../api/types";
import { initial, nextDelay, reduce, staleForMs, type Conn } from "./machine";
import { clearPairing, loadCache, loadPairing, saveCache, savePairing } from "./store";

interface ConnectionValue {
  conn: Conn;
  pairing: Pairing | null;
  /** True until the stored pairing and cache have been read. */
  loading: boolean;
  refresh(): Promise<void>;
  pair(p: Pairing): Promise<void>;
  unpair(): Promise<void>;
  staleForMs: number | null;
}

const Ctx = createContext<ConnectionValue | null>(null);

export function useConnection(): ConnectionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useConnection must be used inside ConnectionProvider");
  return v;
}

export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [conn, setConn] = useState<Conn>(() => initial(false, null));
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const connRef = useRef(conn);
  const inflight = useRef(false);

  const apply = useCallback((c: Conn) => {
    connRef.current = c;
    setConn(c);
  }, []);

  // Load pairing and cached summary once.
  useEffect(() => {
    let alive = true;
    (async () => {
      const [p, cached] = await Promise.all([loadPairing(), loadCache()]);
      if (!alive) return;
      setPairing(p);
      apply(initial(p !== null, p ? cached : null));
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [apply]);

  const poll = useCallback(
    async (p: Pairing, isCurrent: () => boolean) => {
      if (inflight.current) return;
      inflight.current = true;
      try {
        const c = connRef.current;
        const r = await fetchSummary(p, { etag: c.etag, prefer: c.via });
        if (!isCurrent()) return;
        const t = Date.now();
        apply(reduce(c, r, t));
        setNow(t);
        if (r.kind === "fresh") void saveCache(r.summary);
      } finally {
        inflight.current = false;
      }
    },
    [apply],
  );

  // Polling loop: only while paired and the app is active.
  useEffect(() => {
    if (!pairing) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const isCurrent = () => !cancelled;
    const clear = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };

    const schedule = () => {
      clear();
      if (cancelled || AppState.currentState !== "active") return;
      const d = nextDelay(connRef.current);
      if (!Number.isFinite(d)) return;
      timer = setTimeout(async () => {
        await poll(pairing, isCurrent);
        schedule();
      }, d);
    };
    const runNow = async () => {
      clear();
      await poll(pairing, isCurrent);
      schedule();
    };

    if (AppState.currentState === "active") void runNow();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void runNow();
      else clear();
    });
    return () => {
      cancelled = true;
      clear();
      sub.remove();
    };
  }, [pairing, poll]);

  const refresh = useCallback(async () => {
    if (pairing) await poll(pairing, () => true);
  }, [pairing, poll]);

  const pair = useCallback(
    async (p: Pairing) => {
      await savePairing(p);
      apply(initial(true, null));
      setPairing(p);
    },
    [apply],
  );

  const unpair = useCallback(async () => {
    await clearPairing();
    apply(initial(false, null));
    setPairing(null);
  }, [apply]);

  const value = useMemo<ConnectionValue>(
    () => ({ conn, pairing, loading, refresh, pair, unpair, staleForMs: staleForMs(conn, now) }),
    [conn, pairing, loading, refresh, pair, unpair, now],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
