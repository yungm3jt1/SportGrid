import type { ReactNode } from "react";
import { userMessage } from "@/lib/client";
import { Button } from "./Button";
import { cn } from "./cn";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-md bg-sunken", className)} />;
}

/** Lista szkieletów z komunikatem dla czytników ekranu. */
export function SkeletonList({ rows = 3, label = "Ładowanie…" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-dashed border-line-strong bg-surface px-6 py-10 text-center">
      {icon && <div className="mb-3 text-ink-subtle">{icon}</div>}
      <p className="font-semibold text-ink">{title}</p>
      {description && <div className="mt-1 max-w-sm text-sm text-ink-muted">{description}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, title = "Nie udało się wczytać danych", onRetry }: { error: unknown; title?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-danger/25 bg-danger-soft px-4 py-4">
      <p className="font-semibold text-danger">{title}</p>
      <p className="mt-1 text-sm text-ink">{userMessage(error)}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          Spróbuj ponownie
        </Button>
      )}
    </div>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warn" | "danger" | "ok"; title?: string; children: ReactNode }) {
  const t = {
    info: "border-info/20 bg-info-soft",
    warn: "border-warn/25 bg-warn-soft",
    danger: "border-danger/25 bg-danger-soft",
    ok: "border-ok/20 bg-ok-soft",
  }[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("rounded-md border px-3 py-2.5 text-sm text-ink", t)}>
      {title && <p className="font-semibold">{title}</p>}
      <div className={cn(title && "mt-0.5")}>{children}</div>
    </div>
  );
}
