"use client";

import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { PHOTO_LIMITS, plural, uploadFacilityPhoto, userMessage, type FacilityPhoto } from "@/lib/client";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { TextField } from "../ui/Field";
import { Notice } from "../ui/States";
import { formatMb, MAX_LONG_SIDE, PhotoPrepareError, prepareImage, TYPE_LABEL, type PreparedImage } from "./prepareImage";

type Status = "preparing" | "ready" | "uploading" | "failed";

interface QueueItem {
  key: string;
  fileName: string;
  prepared: PreparedImage | null;
  preview: string | null;
  alt: string;
  caption: string;
  status: Status;
  progress: number;
  error: string | null;
  altError: string | null;
}

let seq = 0;

/**
 * Wgrywanie zdjęć zarządcy: wybór plików (lub upuszczenie na komputerze) → podgląd po zmniejszeniu →
 * wymagany opis alternatywny → wysyłka po kolei z paskiem postępu dla każdego pliku.
 */
export function PhotoUploader({
  facilityId,
  facilityName,
  ownerCount,
  onUploaded,
  announce,
}: {
  facilityId: string;
  facilityName: string;
  ownerCount: number;
  onUploaded: (photo: FacilityPhoto) => void;
  announce: (msg: string) => void;
}) {
  const inputId = useId();
  const hintId = useId();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [sending, setSending] = useState(false);
  const alive = useRef(true);
  // Podglądy to object URL-e — trzeba je zwolnić, inaczej trzymają pamięć do zamknięcia karty.
  const previews = useRef(new Set<string>());

  useEffect(() => {
    alive.current = true;
    const urls = previews.current;
    return () => {
      alive.current = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  const patch = (key: string, p: Partial<QueueItem>) => setQueue((q) => q.map((it) => (it.key === key ? { ...it, ...p } : it)));

  function dropItem(key: string) {
    setQueue((q) => {
      const it = q.find((x) => x.key === key);
      if (it?.preview) {
        URL.revokeObjectURL(it.preview);
        previews.current.delete(it.preview);
      }
      return q.filter((x) => x.key !== key);
    });
  }

  const pendingCount = queue.filter((it) => it.status !== "failed" || it.prepared).length;
  const remaining = Math.max(0, PHOTO_LIMITS.maxOwnerPhotos - ownerCount - pendingCount);

  function addFiles(list: FileList | File[]) {
    const files = Array.from(list);
    if (!files.length) return;
    const accepted = files.slice(0, remaining);
    const over = files.length - accepted.length;
    setRejected(
      over > 0
        ? [`Można dodać najwyżej ${PHOTO_LIMITS.maxOwnerPhotos} własnych zdjęć na obiekt — pominięto ${plural(over, "plik", "pliki", "plików")}.`]
        : [],
    );
    const startNo = ownerCount + pendingCount;
    const items: QueueItem[] = accepted.map((f, i) => ({
      key: `up-${++seq}`,
      fileName: f.name,
      prepared: null,
      preview: null,
      // Domyślny opis z nazwy obiektu — zarządca może (i powinien) go doprecyzować.
      alt: `${facilityName} — zdjęcie ${startNo + i + 1}`,
      caption: "",
      status: "preparing",
      progress: 0,
      error: null,
      altError: null,
    }));
    setQueue((q) => [...q, ...items]);
    items.forEach((it, i) => {
      prepareImage(accepted[i])
        .then((prepared) => {
          if (!alive.current) return;
          const preview = URL.createObjectURL(prepared.blob);
          previews.current.add(preview);
          patch(it.key, { prepared, preview, status: "ready" });
        })
        .catch((e: unknown) => {
          if (!alive.current) return;
          const msg = e instanceof PhotoPrepareError ? e.message : `Nie udało się przygotować pliku „${it.fileName}”.`;
          patch(it.key, { status: "failed", error: msg });
          announce(msg);
        });
    });
  }

  async function sendAll() {
    const todo = queue.filter((it) => it.prepared && (it.status === "ready" || it.status === "failed"));
    if (!todo.length) return;
    let invalid = false;
    for (const it of todo) {
      if (!it.alt.trim()) {
        patch(it.key, { altError: "Opis zdjęcia jest wymagany (czytają go osoby niewidome)." });
        invalid = true;
      }
    }
    if (invalid) {
      announce("Uzupełnij opis zdjęcia przed wysłaniem.");
      return;
    }
    setSending(true);
    let ok = 0;
    let failed = 0;
    // Po kolei, nie równolegle: serwer ma limit liczby zdjęć i rate-limit, a pasek postępu jest czytelniejszy.
    for (const it of todo) {
      const prepared = it.prepared!;
      patch(it.key, { status: "uploading", progress: 0, error: null });
      try {
        const file = new File([prepared.blob], prepared.name, { type: prepared.mime });
        const photo = await uploadFacilityPhoto(facilityId, file, { alt: it.alt.trim(), caption: it.caption.trim() || undefined }, (p) =>
          alive.current ? patch(it.key, { progress: p }) : undefined,
        );
        if (!alive.current) return;
        ok++;
        dropItem(it.key);
        onUploaded(photo);
      } catch (e) {
        if (!alive.current) return;
        failed++;
        patch(it.key, { status: "failed", error: userMessage(e) });
      }
    }
    if (!alive.current) return;
    setSending(false);
    announce(
      failed
        ? `Wysłano ${ok} z ${ok + failed}. Nie wysłano: ${plural(failed, "zdjęcie", "zdjęcia", "zdjęć")} — sprawdź komunikat przy pliku.`
        : `Wysłano ${plural(ok, "zdjęcie", "zdjęcia", "zdjęć")}. Mieszkańcy już je widzą.`,
    );
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setDragOver(false);
    if (!sending && remaining > 0) addFiles(e.dataTransfer.files);
  }

  const sendable = queue.filter((it) => it.prepared && it.status !== "uploading").length;
  const preparing = queue.some((it) => it.status === "preparing");
  const full = remaining === 0;

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = full || sending ? "none" : "copy";
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={cn(
          "rounded-lg border-2 border-dashed px-4 py-5 text-center transition-colors",
          dragOver && !full ? "border-brand bg-brand-soft" : "border-line-strong bg-canvas/60",
        )}
      >
        <input
          id={inputId}
          type="file"
          accept={PHOTO_LIMITS.mimes.join(",")}
          multiple
          disabled={full || sending}
          aria-describedby={hintId}
          className="peer sr-only"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            // reset — ponowny wybór tego samego pliku (np. po błędzie) musi wywołać onChange
            e.target.value = "";
          }}
        />
        <label
          htmlFor={inputId}
          className={cn(
            "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md bg-brand px-4 font-medium text-white hover:bg-brand-hover",
            "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand",
            "peer-disabled:cursor-not-allowed peer-disabled:bg-brand/50",
          )}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
          </svg>
          Wybierz zdjęcia
        </label>
        <p id={hintId} className="mt-2 text-sm text-ink-muted">
          {full
            ? `Osiągnięto limit ${PHOTO_LIMITS.maxOwnerPhotos} własnych zdjęć. Usuń któreś, aby dodać nowe.`
            : `${TYPE_LABEL}, do ${formatMb(PHOTO_LIMITS.maxBytes)} (większe zdjęcia zmniejszamy do ${MAX_LONG_SIDE} px). Możesz też przeciągnąć pliki tutaj. Wolne miejsca: ${remaining}.`}
        </p>
      </div>

      {rejected.map((m) => (
        <Notice key={m} tone="warn">
          {m}
        </Notice>
      ))}

      {queue.length > 0 && (
        <ul className="space-y-3" aria-label="Zdjęcia do wysłania">
          {queue.map((it) => (
            <li key={it.key} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3 sm:flex-row">
              <div className="aspect-[4/3] w-full shrink-0 self-start overflow-hidden rounded-md bg-sunken sm:w-40">
                {it.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element -- lokalny object URL, next/image go nie obsłuży
                  <img src={it.preview} alt="" className="size-full object-cover" />
                ) : (
                  <div className="flex size-full items-center justify-center text-sm text-ink-muted">{it.status === "preparing" ? "Przygotowuję podgląd…" : "Brak podglądu"}</div>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <p className="truncate text-sm font-medium text-ink" title={it.fileName}>
                  {it.fileName}
                  {it.prepared && (
                    <span className="font-normal text-ink-muted">
                      {" "}
                      · {it.prepared.width}×{it.prepared.height} px · {formatMb(it.prepared.blob.size)}
                    </span>
                  )}
                </p>
                {it.prepared && (
                  <>
                    <TextField
                      label="Opis zdjęcia (tekst alternatywny)"
                      required
                      maxLength={200}
                      value={it.alt}
                      error={it.altError ?? undefined}
                      hint="Co widać na zdjęciu — np. „Hala sportowa z boiskiem do siatkówki”."
                      disabled={it.status === "uploading"}
                      onChange={(e) => patch(it.key, { alt: e.target.value, altError: null })}
                    />
                    <TextField
                      label="Podpis (opcjonalnie)"
                      maxLength={200}
                      value={it.caption}
                      disabled={it.status === "uploading"}
                      onChange={(e) => patch(it.key, { caption: e.target.value })}
                    />
                  </>
                )}
                {it.status === "uploading" && (
                  <div
                    role="progressbar"
                    aria-label={`Wysyłanie: ${it.fileName}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(it.progress * 100)}
                    className="h-2 overflow-hidden rounded-full bg-sunken"
                  >
                    <div className="h-full bg-brand transition-[width]" style={{ width: `${Math.round(it.progress * 100)}%` }} />
                  </div>
                )}
                {it.error && <Notice tone="danger">{it.error}</Notice>}
                {it.status !== "uploading" && (
                  <Button variant="ghost" size="sm" onClick={() => dropItem(it.key)} disabled={sending} aria-label={`Usuń z listy: ${it.fileName}`}>
                    Usuń z listy
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {queue.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={sendAll} loading={sending} disabled={!sendable || preparing}>
            {sendable > 1 ? `Wyślij zdjęcia (${sendable})` : "Wyślij zdjęcie"}
          </Button>
          {preparing && <span className="text-sm text-ink-muted">Przygotowuję zdjęcia…</span>}
        </div>
      )}
    </div>
  );
}
