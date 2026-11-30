import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { fetchSummary } from "../api/client";
import { hasPendingPush, resyncPush, unregisterOnUnpair } from "../push/register";
import type { Pairing } from "../api/types";
import { initial, nextDelay, reduce, staleForMs, type Conn } from "./machine";
import { clearPairing, clearVia, loadCache, loadPairing, loadVia, saveCache, savePairing, saveVia } from "./store";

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
  const inflight = useRef<number | null>(null);
  // Bumped by pair/unpair so results of requests started before are dropped.
  const generation = useRef(0);

  const apply = useCallback((c: Conn) => {
    connRef.current = c;
    setConn(c);
  }, []);

  // Load pairing and cached summary once.
  useEffect(() => {
    let alive = true;
    (async () => {
      const [p, cached, via] = await Promise.all([loadPairing(), loadCache(), loadVia()]);
      if (!alive) return;
      setPairing(p);
      apply(initial(p !== null, p && cached ? cached.summary : null, cached?.savedAt ?? null, via));
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [apply]);

  // Alerts persist across restarts and re-pairing: register the saved token with whichever PC we are paired to.
  useEffect(() => {
    if (pairing) void resyncPush(pairing, connRef.current.via).catch(() => {});
  }, [pairing]);

  // Retry a register/unregister the PC missed as soon as it answers again.
  const isLive = conn.status === "live";
  useEffect(() => {
    if (!pairing || !isLive) return;
    void hasPendingPush()
      .then((pending) => (pending ? resyncPush(pairing, connRef.current.via) : undefined))
      .catch(() => {});
  }, [pairing, isLive]);

  const poll = useCallback(
    async (p: Pairing, isCurrent: () => boolean = () => true) => {
      const gen = generation.current;
      if (inflight.current === gen) return;
      inflight.current = gen;
      const live = () => gen === generation.current && isCurrent();
      try {
        const c = connRef.current;
        const r = await fetchSummary(p, { etag: c.etag, prefer: c.via });
        if (!live()) return;
        const t = Date.now();
        const before = connRef.current.via;
        apply(reduce(connRef.current, r, t));
        if ((r.kind === "fresh" || r.kind === "unchanged") && r.via !== before) void saveVia(r.via);
        setNow(t);
        if (r.kind === "fresh") await saveCache(r.summary, t);
      } catch {
        // fetchSummary reports failures as results; never break the loop
      } finally {
        if (inflight.current === gen) inflight.current = null;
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
      timer = setTimeout(() => void runNow(), d);
    };
    const runNow = async () => {
      clear();
      try {
        await poll(pairing, isCurrent);
      } finally {
        schedule();
      }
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

  // While stale, tick once a second so staleForMs keeps moving between polls.
  const isStale = conn.status === "stale";
  useEffect(() => {
    if (!isStale) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isStale]);

  const refresh = useCallback(async () => {
    if (pairing) await poll(pairing);
  }, [pairing, poll]);

  const pair = useCallback(
    async (p: Pairing) => {
      generation.current++;
      await savePairing(p);
      clearVia();
      apply(initial(true, null));
      setPairing(p);
    },
    [apply],
  );

  const unpair = useCallback(async () => {
    generation.current++;
    if (pairing) await unregisterOnUnpair(pairing, connRef.current.via).catch(() => {});
    await clearPairing();
    apply(initial(false, null));
    setPairing(null);
  }, [apply, pairing]);

  const value = useMemo<ConnectionValue>(
    () => ({ conn, pairing, loading, refresh, pair, unpair, staleForMs: staleForMs(conn, now) }),
    [conn, pairing, loading, refresh, pair, unpair, now],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
