"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getApi, isApiError, type MetaResponse, type User } from "@/lib/client";

/**
 * Sesja OPCJONALNA dla części publicznej (mieszkaniec): odkrywanie i strony obiektów działają bez logowania,
 * logowanie pojawia się dopiero w lejku rezerwacji — bez utraty kontekstu.
 * Rola zawsze z GET /me (serwer); UI jej nie ustala.
 */
interface PublicSessionValue {
  status: "loading" | "ready";
  user: User | null;
  meta: MetaResponse | null;
  skewMs: number;
  serverNow: () => number;
  /** logowanie demo (POST /auth/demo-login) — po sukcesie `user` jest ustawiony */
  login: (userId: string) => Promise<User>;
  logout: () => Promise<void>;
}

const Ctx = createContext<PublicSessionValue | null>(null);

export function usePublicSession(): PublicSessionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePublicSession poza <PublicSessionProvider>");
  return v;
}

export function PublicSessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ status: "loading" | "ready"; user: User | null; meta: MetaResponse | null; skewMs: number }>({
    status: "loading",
    user: null,
    meta: null,
    skewMs: 0,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const api = getApi();
      const t0 = Date.now();
      const [me, meta] = await Promise.all([
        api.me().catch((e) => {
          if (isApiError(e) && e.status === 401) return null;
          return null;
        }),
        api.meta().catch(() => null),
      ]);
      if (cancelled) return;
      const rtt = Date.now() - t0;
      setState({ status: "ready", user: me, meta, skewMs: meta ? Date.parse(meta.serverNow) + rtt / 2 - Date.now() : 0 });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (userId: string) => {
    const { user } = await getApi().demoLogin(userId);
    setState((s) => ({ ...s, user }));
    return user;
  }, []);

  const logout = useCallback(async () => {
    await getApi().logout().catch(() => undefined);
    setState((s) => ({ ...s, user: null }));
  }, []);

  const value = useMemo<PublicSessionValue>(
    () => ({ ...state, serverNow: () => Date.now() + state.skewMs, login, logout }),
    [state, login, logout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
