"use client";

import { useRef, useState, type DragEvent } from "react";
import type { FacilityPhoto, PhotoSource } from "@/lib/client";
import { Badge, type Tone } from "../ui/Badge";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { TextField } from "../ui/Field";
import { PhotoAttributionLine } from "./PhotoAttribution";

export const SOURCE_LABEL: Record<PhotoSource, [Tone, string]> = {
  OWNER: ["brand", "Właściciel"],
  WIKIMEDIA: ["info", "Wikimedia Commons"],
  OSM: ["info", "OSM"],
};

/** Typ danych przeciągania kafelków — odróżnia je od plików upuszczanych do wgrania. */
export const DRAG_TYPE = "application/x-sportgrid-photo";

export interface TileActions {
  move: (id: string, to: number) => void;
  toggleHidden: (photo: FacilityPhoto) => Promise<void>;
  remove: (photo: FacilityPhoto) => Promise<boolean>;
  saveText: (photo: FacilityPhoto, alt: string, caption: string) => Promise<boolean>;
}

export function PhotoTile({
  photo,
  ownerIndex,
  ownerTotal,
  galleryPos,
  canManage,
  pending,
  actions,
  moveRef,
}: {
  photo: FacilityPhoto;
  /** pozycja wśród zdjęć właściciela (0..n−1) albo null dla zewnętrznych */
  ownerIndex: number | null;
  ownerTotal: number;
  /** pozycja w galerii mieszkańca (1..n) albo null, gdy ukryte */
  galleryPos: number | null;
  canManage: boolean;
  pending: boolean;
  actions: TileActions;
  moveRef: (key: string, el: HTMLButtonElement | null) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const [alt, setAlt] = useState(photo.alt);
  const [caption, setCaption] = useState(photo.caption ?? "");
  const [altError, setAltError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [broken, setBroken] = useState(false);
  const [dropTarget, setDropTarget] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);

  const isOwner = photo.source === "OWNER";
  const [tone, label] = SOURCE_LABEL[photo.source];
  const ordinal = ownerIndex !== null ? `Zdjęcie ${ownerIndex + 1} z ${ownerTotal}` : photo.alt;

  // Fokus wędruje do potwierdzenia i z powrotem — użytkownik klawiatury nie gubi miejsca na stronie.
  // (rAF, bo przycisk docelowy pojawia się dopiero po renderze)
  function setConfirm(v: boolean) {
    setConfirming(v);
    requestAnimationFrame(() => (v ? confirmRef : deleteRef).current?.focus());
  }

  async function saveText() {
    if (!alt.trim()) {
      setAltError("Opis zdjęcia jest wymagany.");
      return;
    }
    setSaving(true);
    const ok = await actions.saveText(photo, alt.trim(), caption.trim());
    setSaving(false);
    if (ok) {
      setEditing(false);
      requestAnimationFrame(() => editRef.current?.focus());
    }
  }

  const dragProps =
    canManage && isOwner && ownerIndex !== null
      ? {
          draggable: !pending && !editing && !confirming,
          onDragStart: (e: DragEvent<HTMLElement>) => {
            e.dataTransfer.setData(DRAG_TYPE, photo.id);
            e.dataTransfer.effectAllowed = "move";
          },
          onDragOver: (e: DragEvent<HTMLElement>) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setDropTarget(true);
          },
          onDragLeave: () => setDropTarget(false),
          onDrop: (e: DragEvent<HTMLElement>) => {
            const id = e.dataTransfer.getData(DRAG_TYPE);
            setDropTarget(false);
            if (!id) return;
            e.preventDefault();
            if (id !== photo.id) actions.move(id, ownerIndex);
          },
        }
      : {};

  return (
    <article
      {...dragProps}
      aria-label={ordinal}
      data-testid={`photo-tile-${photo.id}`}
      className={cn(
        "flex h-full flex-col overflow-hidden rounded-lg border bg-surface shadow-card",
        dropTarget ? "border-brand ring-2 ring-brand/40" : "border-line",
        dragProps.draggable && "md:cursor-grab",
      )}
    >
      <div className="relative aspect-[4/3] bg-sunken">
        {broken ? (
          <div className="flex size-full items-center justify-center px-3 text-center text-sm text-ink-muted">Nie udało się wczytać podglądu</div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- miniatury Commons i /raw: next/image nie ma tu nic do optymalizacji
          <img
            src={photo.url}
            alt={photo.alt}
            width={photo.width}
            height={photo.height}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setBroken(true)}
            className={cn("size-full object-cover", photo.hidden && "opacity-40 grayscale")}
          />
        )}
        <div className="absolute inset-x-2 top-2 flex flex-wrap gap-1.5">
          <Badge tone={tone} className="bg-surface/95">
            {label}
          </Badge>
          {photo.hidden && (
            <Badge tone="warn" className="bg-surface/95">
              Ukryte
            </Badge>
          )}
          {galleryPos === 1 && (
            <Badge tone="ok" className="bg-surface/95">
              Okładka
            </Badge>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3 text-sm">
        {editing ? (
          <div className="space-y-2">
            <TextField
              label="Opis zdjęcia (tekst alternatywny)"
              required
              maxLength={200}
              value={alt}
              error={altError ?? undefined}
              onChange={(e) => (setAlt(e.target.value), setAltError(null))}
              autoFocus
            />
            <TextField label="Podpis (opcjonalnie)" maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} />
            <div className="flex gap-2">
              <Button size="sm" onClick={saveText} loading={saving}>
                Zapisz
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setEditing(false);
                  setAlt(photo.alt);
                  setCaption(photo.caption ?? "");
                  setAltError(null);
                  requestAnimationFrame(() => editRef.current?.focus());
                }}
              >
                Anuluj
              </Button>
            </div>
          </div>
        ) : (
          <>
            <p className="font-medium text-ink">{photo.alt}</p>
            {photo.caption && <p className="text-ink-muted">{photo.caption}</p>}
          </>
        )}
        <PhotoAttributionLine photo={photo} className="text-xs text-ink-muted" />
        <p className="text-xs text-ink-subtle">
          {galleryPos ? `Pozycja w galerii mieszkańca: ${galleryPos}` : "Niewidoczne dla mieszkańców"} · {photo.width}×{photo.height} px
        </p>

        {canManage && !editing && (
          <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-3">
            {isOwner && ownerIndex !== null && (
              <>
                <Button
                  ref={(el) => moveRef(`${photo.id}:up`, el)}
                  variant="secondary"
                  size="sm"
                  disabled={pending || ownerIndex === 0}
                  aria-label={`W górę — ${ordinal}`}
                  onClick={() => actions.move(photo.id, ownerIndex - 1)}
                >
                  <span aria-hidden="true">↑</span> W górę
                </Button>
                <Button
                  ref={(el) => moveRef(`${photo.id}:down`, el)}
                  variant="secondary"
                  size="sm"
                  disabled={pending || ownerIndex === ownerTotal - 1}
                  aria-label={`W dół — ${ordinal}`}
                  onClick={() => actions.move(photo.id, ownerIndex + 1)}
                >
                  <span aria-hidden="true">↓</span> W dół
                </Button>
                <Button ref={editRef} variant="ghost" size="sm" disabled={pending} onClick={() => setEditing(true)} aria-label={`Edytuj opis — ${ordinal}`}>
                  Edytuj opis
                </Button>
                {!confirming && (
                  <Button ref={deleteRef} variant="danger" size="sm" disabled={pending} onClick={() => setConfirm(true)} aria-label={`Usuń — ${ordinal}`}>
                    Usuń
                  </Button>
                )}
              </>
            )}
            {!isOwner && (
              <Button
                variant="secondary"
                size="sm"
                // Przełącznik: stała etykieta + aria-pressed (stan ogłasza czytnik), wizualnie — wyróżnienie i plakietka „Ukryte”.
                aria-pressed={photo.hidden}
                loading={pending}
                onClick={() => actions.toggleHidden(photo)}
                aria-label={`Ukryj zdjęcie: ${photo.alt}`}
                className={cn(photo.hidden && "border-warn bg-warn-soft text-warn hover:bg-warn-soft")}
              >
                Ukryj
              </Button>
            )}
          </div>
        )}

        {canManage && confirming && (
          <div role="group" aria-label="Potwierdź usunięcie" className="rounded-md border border-danger/25 bg-danger-soft p-3">
            <p className="font-medium text-ink">Usunąć to zdjęcie? Tej operacji nie można cofnąć.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                ref={confirmRef}
                variant="danger"
                size="sm"
                loading={pending}
                onClick={async () => {
                  // Po sukcesie kafelek znika — fokus przenosi menedżer; przy błędzie zostajemy w potwierdzeniu.
                  await actions.remove(photo);
                }}
              >
                Tak, usuń
              </Button>
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(false)}>
                Anuluj
              </Button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
