"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getApi, isApiError, PHOTO_LIMITS, plural, userMessage, type FacilityPhoto, type FacilityPhotosResponse } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { Button } from "../ui/Button";
import { Card, CardBody, CardHeader } from "../ui/Card";
import { EmptyState, ErrorState, Notice, SkeletonList } from "../ui/States";
import { PhotoTile, type TileActions } from "./PhotoTile";
import { PhotoUploader } from "./PhotoUploader";

/** Zarządca widzi też ukryte (?all=1); bez uprawnień serwer zwraca 401/403 — wtedy podgląd publiczny tylko do odczytu. */
async function loadPhotos(facilityId: string, signal: AbortSignal): Promise<FacilityPhotosResponse> {
  const api = getApi();
  try {
    return await api.facilityPhotos(facilityId, { all: true }, signal);
  } catch (e) {
    if (isApiError(e) && (e.status === 401 || e.status === 403)) {
      const pub = await api.facilityPhotos(facilityId, {}, signal);
      return { ...pub, canManage: false };
    }
    throw e;
  }
}

/** Efektywna kolejność jak na serwerze: zdjęcia właściciela (wg position), potem zewnętrzne. */
function split(items: FacilityPhoto[]) {
  return {
    owners: items.filter((p) => p.source === "OWNER"),
    external: items.filter((p) => p.source !== "OWNER"),
  };
}

/**
 * Menedżer zdjęć obiektu (operator MOSiR lub szkoła-właściciel). Uprawnienia sprawdza serwer —
 * UI jedynie chowa akcje, gdy `canManage === false`.
 */
export function PhotoManager({ facilityId, facilityName }: { facilityId: string; facilityName: string }) {
  const q = useQuery((signal) => loadPhotos(facilityId, signal), [facilityId]);
  const { setData, refetch } = q;
  const [error, setError] = useState<unknown>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [reverting, setReverting] = useState<"idle" | "confirm" | "pending">("idle");
  const moveButtons = useRef(new Map<string, HTMLButtonElement>());
  const ownersHeading = useRef<HTMLHeadingElement>(null);
  const revertConfirm = useRef<HTMLButtonElement>(null);
  const revertOpen = useRef<HTMLButtonElement>(null);
  // Zmiany kolejności idą łańcuchem: szybkie wciskanie „W górę” nie wyśle równoległych, sprzecznych żądań.
  const reorderChain = useRef<Promise<unknown>>(Promise.resolve());
  const reorderSeq = useRef(0);
  const statusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(statusTimer.current), []);

  /** Czyszczenie i ponowne ustawienie — ten sam komunikat dwa razy z rzędu też zostanie odczytany. */
  const announce = useCallback((msg: string) => {
    setStatus("");
    clearTimeout(statusTimer.current);
    statusTimer.current = setTimeout(() => setStatus(msg), 60);
  }, []);

  const items = q.data?.items ?? [];
  const canManage = q.data?.canManage ?? false;
  const { owners, external } = split(items);
  const visibleOrder = [...owners, ...external].filter((p) => !p.hidden);
  const galleryPos = new Map(visibleOrder.map((p, i) => [p.id, i + 1]));
  const hiddenExternal = external.filter((p) => p.hidden).length;

  const replaceItems = (next: FacilityPhoto[]) => setData((d) => (d ? { ...d, items: next } : d));

  const move: TileActions["move"] = (id, to) => {
    const cur = split(q.data?.items ?? []);
    const from = cur.owners.findIndex((p) => p.id === id);
    if (from < 0 || to < 0 || to >= cur.owners.length || from === to) return;
    const nextOwners = [...cur.owners];
    const [moved] = nextOwners.splice(from, 1);
    nextOwners.splice(to, 0, moved);
    const prev = q.data?.items ?? [];
    replaceItems([...nextOwners.map((p, i) => ({ ...p, position: i })), ...cur.external]);
    setError(null);
    announce(`Przeniesiono zdjęcie na pozycję ${to + 1} z ${nextOwners.length}.`);

    // Fokus zostaje na tym samym zdjęciu; gdy dotarło na skraj, przechodzi na drugi (aktywny) przycisk.
    const dir = to < from ? "up" : "down";
    const edge = (dir === "up" && to === 0) || (dir === "down" && to === nextOwners.length - 1);
    requestAnimationFrame(() => moveButtons.current.get(`${id}:${edge ? (dir === "up" ? "down" : "up") : dir}`)?.focus());

    const ids = nextOwners.map((p) => p.id);
    const mySeq = ++reorderSeq.current;
    reorderChain.current = reorderChain.current
      .catch(() => undefined)
      .then(() => getApi().admin.reorderPhotos(facilityId, ids))
      .then((res) => {
        // Tylko ostatnia odpowiedź nadpisuje stan — starsze są już nieaktualne względem UI.
        if (mySeq === reorderSeq.current) setData(() => res);
      })
      .catch((e) => {
        if (mySeq !== reorderSeq.current) return;
        // Wycofanie optymistycznej zmiany; pełne odświeżenie, bo wcześniejsze kroki łańcucha mogły się udać.
        replaceItems(prev);
        setError(e);
        announce("Nie udało się zapisać kolejności. Przywrócono poprzednią.");
        void refetch();
      });
  };

  const toggleHidden: TileActions["toggleHidden"] = async (photo) => {
    const prev = q.data?.items ?? [];
    const hidden = !photo.hidden;
    setBusy(photo.id);
    setError(null);
    replaceItems(prev.map((p) => (p.id === photo.id ? { ...p, hidden } : p)));
    try {
      const updated = await getApi().admin.updatePhoto(facilityId, photo.id, { hidden });
      setData((d) => (d ? { ...d, items: d.items.map((p) => (p.id === updated.id ? updated : p)) } : d));
      announce(hidden ? "Zdjęcie ukryte — mieszkańcy go nie zobaczą." : "Zdjęcie znów jest widoczne dla mieszkańców.");
    } catch (e) {
      replaceItems(prev);
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  const remove: TileActions["remove"] = async (photo) => {
    setBusy(photo.id);
    setError(null);
    try {
      await getApi().admin.deletePhoto(facilityId, photo.id);
      setData((d) => (d ? { ...d, items: d.items.filter((p) => p.id !== photo.id) } : d));
      announce("Zdjęcie usunięte.");
      // Kafelek znika — fokus na nagłówek sekcji, żeby nie spadł na początek strony.
      requestAnimationFrame(() => ownersHeading.current?.focus());
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const saveText: TileActions["saveText"] = async (photo, alt, caption) => {
    setBusy(photo.id);
    setError(null);
    try {
      const updated = await getApi().admin.updatePhoto(facilityId, photo.id, { alt, caption: caption || null });
      setData((d) => (d ? { ...d, items: d.items.map((p) => (p.id === updated.id ? updated : p)) } : d));
      announce("Zapisano opis zdjęcia.");
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      setBusy(null);
    }
  };

  function onUploaded(photo: FacilityPhoto) {
    // Nowe zdjęcie właściciela trafia na koniec jego zdjęć (serwer nadaje position = max + 1).
    setData((d) => {
      if (!d) return d;
      const s = split(d.items.filter((p) => p.id !== photo.id));
      return { ...d, items: [...s.owners, photo, ...s.external] };
    });
  }

  function openRevert(v: boolean) {
    setReverting(v ? "confirm" : "idle");
    requestAnimationFrame(() => (v ? revertConfirm : revertOpen).current?.focus());
  }

  async function revert() {
    setReverting("pending");
    setError(null);
    try {
      const res = await getApi().admin.revertPhotos(facilityId);
      setData(() => res);
      setReverting("idle");
      announce("Przywrócono zdjęcia zewnętrzne. Twoje zdjęcia zostały usunięte.");
      requestAnimationFrame(() => revertOpen.current?.focus());
    } catch (e) {
      setError(e);
      setReverting("confirm");
    }
  }

  const actions: TileActions = { move, toggleHidden, remove, saveText };
  const registerMove = (key: string, el: HTMLButtonElement | null) => {
    if (el) moveButtons.current.set(key, el);
    else moveButtons.current.delete(key);
  };

  if (q.loading) return <SkeletonList rows={3} label="Ładowanie zdjęć…" />;
  if (q.error) return <ErrorState error={q.error} title="Nie udało się wczytać zdjęć" onRetry={refetch} />;

  const renderGrid = (list: FacilityPhoto[], owner: boolean) => (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {list.map((p, i) => (
        <li key={p.id}>
          <PhotoTile
            photo={p}
            ownerIndex={owner ? i : null}
            ownerTotal={owners.length}
            galleryPos={galleryPos.get(p.id) ?? null}
            canManage={canManage}
            pending={busy === p.id}
            actions={actions}
            moveRef={registerMove}
          />
        </li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-6" data-testid="photo-manager">
      {/* Region na komunikaty o wyniku akcji (wysyłka, kolejność, usuwanie) — widoczny i odczytywany przez czytniki. */}
      <div role="status" aria-live="polite" aria-atomic="true" className="min-h-5 text-sm font-medium text-ink">
        {status}
      </div>
      {error ? <Notice tone="danger">{userMessage(error)}</Notice> : null}

      {!canManage && (
        <Notice tone="info">Podgląd tylko do odczytu — zdjęciami tego obiektu zarządza operator MOSiR lub szkoła, do której należy.</Notice>
      )}

      {canManage && (
        <Card>
          <CardHeader
            title="Dodaj zdjęcia"
            description="Twoje zdjęcia wyświetlają się przed zdjęciami z Wikimedia Commons."
          />
          <CardBody>
            <PhotoUploader facilityId={facilityId} facilityName={facilityName} ownerCount={owners.length} onUploaded={onUploaded} announce={announce} />
          </CardBody>
        </Card>
      )}

      {items.length === 0 ? (
        <EmptyState
          title="Brak zdjęć"
          description="Mieszkańcy widzą ilustrację zastępczą. Dodaj pierwsze zdjęcie obiektu, aby pokazać, jak wygląda naprawdę."
        />
      ) : (
        <>
          <section aria-labelledby={`owners-${facilityId}`} className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={`owners-${facilityId}`} ref={ownersHeading} tabIndex={-1} className="text-lg font-semibold text-ink">
                Twoje zdjęcia ({owners.length}/{PHOTO_LIMITS.maxOwnerPhotos})
              </h2>
              {canManage && owners.length > 1 && (
                <p className="text-sm text-ink-muted">Kolejność zmienisz przyciskami „W górę” / „W dół” (lub przeciągając na komputerze).</p>
              )}
            </div>
            {owners.length ? renderGrid(owners, true) : <p className="text-sm text-ink-muted">Nie dodano jeszcze własnych zdjęć.</p>}
          </section>

          <section aria-labelledby={`external-${facilityId}`} className="space-y-3">
            <div>
              <h2 id={`external-${facilityId}`} className="text-lg font-semibold text-ink">
                Zdjęcia zewnętrzne ({external.length})
              </h2>
              <p className="text-sm text-ink-muted">
                Z Wikimedia Commons i OpenStreetMap, na wolnych licencjach — można je tylko ukryć, nie usunąć. Autor i licencja są zawsze widoczne w galerii.
              </p>
            </div>
            {external.length ? renderGrid(external, false) : <p className="text-sm text-ink-muted">Brak wolnych zdjęć tego obiektu w zewnętrznych źródłach.</p>}
          </section>
        </>
      )}

      {canManage && (
        <Card>
          <CardHeader title="Przywróć zdjęcia zewnętrzne" description="Usuwa wszystkie Twoje zdjęcia i ponownie pokazuje ukryte zdjęcia z Wikimedia Commons i OSM." />
          <CardBody>
            {reverting === "idle" ? (
              <Button
                ref={revertOpen}
                variant="danger"
                onClick={() => openRevert(true)}
                disabled={owners.length === 0 && hiddenExternal === 0}
                data-testid="photos-revert"
              >
                Przywróć zdjęcia zewnętrzne
              </Button>
            ) : (
              <div role="group" aria-label="Potwierdź przywrócenie" className="space-y-3 rounded-md border border-danger/25 bg-danger-soft p-3">
                <p className="text-sm text-ink">
                  Usuniesz <strong>{plural(owners.length, "własne zdjęcie", "własne zdjęcia", "własnych zdjęć")}</strong>
                  {hiddenExternal > 0 && ` i odkryjesz ${plural(hiddenExternal, "ukryte zdjęcie zewnętrzne", "ukryte zdjęcia zewnętrzne", "ukrytych zdjęć zewnętrznych")}`}. Tej operacji nie można cofnąć.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button ref={revertConfirm} variant="danger" onClick={revert} loading={reverting === "pending"} data-testid="photos-revert-confirm">
                    Tak, usuń moje zdjęcia i przywróć
                  </Button>
                  <Button variant="ghost" onClick={() => openRevert(false)} disabled={reverting === "pending"}>
                    Anuluj
                  </Button>
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
