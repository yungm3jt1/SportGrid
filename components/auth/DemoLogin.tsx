"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { getApi, ROLE_LABEL, userMessage, type Role, type User } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { DemoDataBanner } from "../layout/DemoDataBanner";
import { Badge, type Tone } from "../ui/Badge";
import { Spinner } from "../ui/Spinner";
import { ErrorState, Notice, SkeletonList } from "../ui/States";
import { cn } from "../ui/cn";
import { HOME_BY_ROLE } from "./Session";

/** Co można pokazać danym kontem (opis scenariuszy z README backendu). */
const HINTS: Record<string, string> = {
  "res-001": "Znajdź wolny termin, zarezerwuj, zapłać (mock), odbierz bilet i otwórz wejście.",
  "res-002": "Lider grupy futsalowej — może rezerwować salę LO 103 (tylko dla grup).",
  "school-01-admin": "Harmonogram Orlika SP 101: lekcje, okna MOSiR, rezerwacje.",
  "school-03-admin": "Sala LO 103 udostępniana wyłącznie grupom.",
  "school-04-admin": "Sala SP 104: dodaj blokadę i zobacz konflikt z rezerwacją.",
  "operator-01": "Pulpit, harmonogram, dopasowanie terminów (algorytm vs FIFO), urządzenia.",
  "municipal-01": "Raport pilotażu i benchmark algorytmu — tylko odczyt.",
};

/** Role ukryte na ekranie wyboru konta (panel gminy zostaje w kodzie i pod /municipal, ale nie jest prezentowany). */
const HIDDEN_ROLES = new Set<Role>(["MUNICIPAL"]);

const ROLE_TONE: Record<Role, Tone> = { RESIDENT: "brand", SCHOOL: "info", OPERATOR: "ok", MUNICIPAL: "neutral" };

export function DemoLogin() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const accounts = useQuery(() => getApi().demoAccounts().then((r) => r.items), []);
  const meta = useQuery(() => getApi().meta(), []);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function login(u: User) {
    if (pending) return;
    setPending(u.id);
    setError(null);
    try {
      const { user } = await getApi().demoLogin(u.id);
      const home = HOME_BY_ROLE[user.role];
      // powrót tylko na ścieżkę tej aplikacji (ochrona przed open redirect: „//host”, „http:”)
      const safe = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
      const staffArea = /^\/(operator|school|municipal)(\/|$)/;
      router.push(safe && (user.role === "RESIDENT" ? !staffArea.test(safe) : safe.startsWith(home)) ? safe : home);
    } catch (e) {
      setError(e);
      setPending(null);
    }
  }

  return (
    <div className="min-h-dvh">
      <DemoDataBanner meta={meta.data} />
      <main id="main" className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-lg bg-brand text-lg font-bold text-white">
            S
          </span>
          <span className="text-lg font-semibold">SportGrid</span>
        </div>
        <h1 className="mt-6 max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">Zaloguj się</h1>
        <p className="mt-3 max-w-2xl text-[17px] text-ink-muted">
          Wersja demonstracyjna: wybierz konto. Mieszkańcy mogą też szukać obiektów bez logowania —{" "}
          <Link href="/app" className="font-medium text-brand underline">przejdź do wyszukiwarki</Link>.
        </p>

        <section aria-labelledby="accounts" className="mt-10">
          <h2 id="accounts" className="text-lg font-semibold">
            Wybierz konto demo
          </h2>
          <p className="mt-1 text-sm text-ink-muted">Logowanie jednym kliknięciem działa tylko w trybie demo. Rola pochodzi z bazy — nie z wyboru w przeglądarce.</p>

          {error ? (
            <div className="mt-4">
              <Notice tone="danger" title="Nie udało się zalogować">
                {userMessage(error)}
              </Notice>
            </div>
          ) : null}

          <div className="mt-4">
            {accounts.loading ? (
              <SkeletonList rows={4} label="Ładowanie kont demo…" />
            ) : accounts.error ? (
              <ErrorState error={accounts.error} title="Nie udało się pobrać kont demo" onRetry={accounts.refetch} />
            ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {accounts.data!.filter((u) => !HIDDEN_ROLES.has(u.role)).map((u) => (
                  <li key={u.id}>
                    <button
                      type="button"
                      onClick={() => login(u)}
                      disabled={pending !== null}
                      data-testid={`login-${u.id}`}
                      className={cn(
                        "flex h-full w-full flex-col items-start rounded-lg border border-line bg-surface p-4 text-left shadow-card transition-colors",
                        "hover:border-brand/40 hover:bg-brand-soft/40 disabled:cursor-wait disabled:opacity-70",
                      )}
                    >
                      <span className="flex w-full items-center justify-between gap-2">
                        <Badge tone={ROLE_TONE[u.role]}>{ROLE_LABEL[u.role]}</Badge>
                        {pending === u.id && <Spinner className="size-4" />}
                      </span>
                      <span className="mt-2 font-semibold text-ink">{u.displayName}</span>
                      <span className="mt-1 text-sm text-ink-muted">{HINTS[u.id] ?? "Konto demonstracyjne."}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {meta.data && (
          <p className="mt-10 max-w-3xl text-xs text-ink-subtle">
            {meta.data.disclaimer} Ziarno danych: {meta.data.seed ?? "—"}, data kotwicy: {meta.data.anchorDate ?? "—"}.
          </p>
        )}
      </main>
    </div>
  );
}
