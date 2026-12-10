"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getApi, isApiError, ROLE_LABEL, type MetaResponse, type Role, type User } from "@/lib/client";
import { Button } from "../ui/Button";
import { ErrorState, SkeletonList } from "../ui/States";

interface SessionValue {
  user: User;
  meta: MetaResponse | null;
  /** serverNow − Date.now() z /meta (ms) — korekta zegara urządzenia */
  skewMs: number;
  /** „Teraz” według serwera (uwzględnia zegar demo) */
  serverNow: () => number;
  logout: () => Promise<void>;
}

const Ctx = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession poza <RoleGate>");
  return v;
}

export const HOME_BY_ROLE: Record<Role, string> = {
  RESIDENT: "/app",
  SCHOOL: "/school",
  OPERATOR: "/operator",
  MUNICIPAL: "/municipal",
};

/**
 * Wymaga sesji i jednej z ról. Rola pochodzi z GET /me (z bazy), UI jej nie ustala.
 * 401 -> /logowanie (konta demo) z powrotem na tę stronę.
 */
export function RoleGate({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<{ user?: User; meta?: MetaResponse | null; skewMs: number; error?: unknown }>({ skewMs: 0 });

  const load = useCallback(async () => {
    setState({ skewMs: 0 });
    try {
      const api = getApi();
      const t0 = Date.now();
      const [user, meta] = await Promise.all([api.me(), api.meta().catch(() => null)]);
      const rtt = Date.now() - t0;
      const skewMs = meta ? Date.parse(meta.serverNow) + rtt / 2 - Date.now() : 0;
      setState({ user, meta, skewMs });
    } catch (e) {
      if (isApiError(e) && e.status === 401) {
        router.replace(`/logowanie?next=${encodeURIComponent(pathname)}`);
        return;
      }
      setState({ skewMs: 0, error: e });
    }
  }, [pathname, router]);

  useEffect(() => {
    void load();
    // tylko przy wejściu do sekcji
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = useCallback(async () => {
    await getApi().logout().catch(() => undefined);
    router.replace("/logowanie");
  }, [router]);

  const value = useMemo<SessionValue | null>(
    () =>
      state.user
        ? { user: state.user, meta: state.meta ?? null, skewMs: state.skewMs, serverNow: () => Date.now() + state.skewMs, logout }
        : null,
    [state, logout],
  );

  if (state.error)
    return (
      <div className="mx-auto max-w-md p-6">
        <ErrorState error={state.error} title="Nie udało się sprawdzić sesji" onRetry={load} />
      </div>
    );
  if (!value)
    return (
      <div className="mx-auto max-w-md p-6">
        <SkeletonList rows={3} label="Sprawdzanie sesji…" />
      </div>
    );
  if (!roles.includes(value.user.role))
    return (
      <div className="mx-auto max-w-md p-6">
        <div role="alert" className="rounded-lg border border-line bg-surface p-5 shadow-card">
          <h1 className="text-lg font-semibold">Ta sekcja jest dla innej roli</h1>
          <p className="mt-1 text-ink-muted">
            Jesteś zalogowany jako <strong>{value.user.displayName}</strong> ({ROLE_LABEL[value.user.role]}).
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={HOME_BY_ROLE[value.user.role]} className="inline-flex h-10 items-center rounded-md bg-brand px-4 font-medium text-white hover:bg-brand-hover">
              Przejdź do swojego panelu
            </Link>
            <Button variant="secondary" onClick={logout}>
              Zmień konto
            </Button>
          </div>
        </div>
      </div>
    );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
