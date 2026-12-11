/**
 * [v0.5] Zdjęcia obiektów: zewnętrzne (Wikimedia Commons / OSM — z importu) i wgrane przez zarządcę (OWNER).
 * Zarządca = OPERATOR (każdy obiekt) albo SCHOOL tylko dla obiektów swojej szkoły. UI jedynie chowa akcje —
 * uprawnienia egzekwujemy tutaj. Zdjęcia zarządcy zawsze wyświetlają się przed zewnętrznymi (orderPhotos).
 */
import { createHash } from "node:crypto";
import type { Facility, User } from "@prisma/client";
import type * as C from "@/lib/contracts/domain";
import { PHOTO_LIMITS } from "@/lib/contracts/domain";
import type { FacilityPhotosResponse } from "@/lib/contracts/api";
import { prisma } from "../db";
import { rateLimit } from "../auth";
import { AppError, err } from "../errors";
import { toPhoto } from "../mappers";
import { imageSize, sniffImageMime, stripImageMetadata } from "../domain/image";
import { orderPhotos, PHOTO_LIST_SELECT } from "../domain/photos";
import { logEvent } from "./events";

export { orderPhotos } from "../domain/photos";

/** Zapas na nagłówki multipart ponad sam plik (Content-Length całego żądania). */
export const UPLOAD_OVERHEAD_BYTES = 64 * 1024;

export function canManagePhotos(user: User | null, facility: Pick<Facility, "schoolId">): boolean {
  if (!user) return false;
  if (user.role === "OPERATOR") return true;
  return user.role === "SCHOOL" && !!user.schoolId && user.schoolId === facility.schoolId;
}

async function loadFacility(facilityId: string) {
  const f = await prisma.facility.findUnique({ where: { id: facilityId }, select: { id: true, schoolId: true, name: true } });
  if (!f) throw err.notFound("Obiekt");
  return f;
}

/** Wymaga zalogowanego zarządcy obiektu (401 bez sesji, 403 bez uprawnień, 404 gdy obiekt nie istnieje). */
export async function requirePhotoManager(user: User | null, facilityId: string) {
  if (!user) throw err.unauthenticated();
  const f = await loadFacility(facilityId);
  if (!canManagePhotos(user, f)) throw err.forbidden("Brak uprawnień do zdjęć tego obiektu");
  return f;
}

async function itemsFor(facilityId: string, includeHidden: boolean): Promise<C.FacilityPhoto[]> {
  const rows = await prisma.facilityPhoto.findMany({
    where: { facilityId, ...(includeHidden ? {} : { hidden: false }) },
    select: PHOTO_LIST_SELECT,
  });
  return orderPhotos(rows).map((p) => toPhoto(p, facilityId));
}

/** Publiczne: widoczne zdjęcia. all=true (tylko zarządca) dołącza ukryte — do menedżera zdjęć. */
export async function listPhotos(facilityId: string, viewer: User | null, all: boolean): Promise<FacilityPhotosResponse> {
  const f = await loadFacility(facilityId);
  const canManage = canManagePhotos(viewer, f);
  if (all) {
    if (!viewer) throw err.unauthenticated();
    if (!canManage) throw err.forbidden("Brak uprawnień do zdjęć tego obiektu");
  }
  return { items: await itemsFor(facilityId, all), canManage };
}

export interface UploadInput {
  bytes: Uint8Array;
  /** typ zadeklarowany przez klienta — tylko do porównania z rozpoznanym */
  declaredMime: string | null;
  alt: string;
  caption: string | null;
}

/** Walidacja pliku (bez bazy): rozmiar, magic bytes, wymiary. Zwraca plik po usunięciu metadanych. */
export function validateUpload(input: Pick<UploadInput, "bytes" | "declaredMime">) {
  if (input.bytes.length === 0) throw err.validation("Pusty plik");
  if (input.bytes.length > PHOTO_LIMITS.maxBytes) throw new AppError("PAYLOAD_TOO_LARGE", "Plik jest za duży (maks. 5 MB)");
  const mime = sniffImageMime(input.bytes);
  if (!mime || !(PHOTO_LIMITS.mimes as readonly string[]).includes(mime)) {
    throw err.validation("Dozwolone są tylko pliki JPEG, PNG lub WEBP", { reason: "UNSUPPORTED_TYPE" });
  }
  // Zadeklarowany typ (np. z rozszerzenia) musi zgadzać się z treścią — inaczej to podróbka albo pomyłka.
  const declared = (input.declaredMime ?? "").toLowerCase();
  if (declared && declared !== "application/octet-stream" && declared !== mime) {
    throw err.validation("Typ pliku nie zgadza się z jego zawartością", { reason: "MIME_MISMATCH", detected: mime });
  }
  const size = imageSize(input.bytes, mime);
  if (!size) throw err.validation("Nie udało się odczytać wymiarów obrazu", { reason: "BAD_IMAGE" });
  const { minSide, maxSide } = PHOTO_LIMITS;
  if (Math.min(size.width, size.height) < minSide || Math.max(size.width, size.height) > maxSide) {
    throw err.validation(`Obraz musi mieć boki od ${minSide} do ${maxSide} px`, { reason: "BAD_DIMENSIONS", ...size });
  }
  return { mime, ...size, bytes: stripImageMetadata(input.bytes, mime) };
}

export async function addOwnerPhoto(user: User, facilityId: string, input: UploadInput, at: Date): Promise<C.FacilityPhoto> {
  await requirePhotoManager(user, facilityId);
  rateLimit(`photo:${user.id}`, 30, 10 * 60_000);
  const file = validateUpload(input);
  const sha256 = createHash("sha256").update(file.bytes).digest("hex");

  const row = await prisma.$transaction(async (tx) => {
    // blokada wiersza obiektu: limit 12 i position = max+1 bez wyścigów przy równoległych uploadach
    await tx.$queryRaw`SELECT id FROM "Facility" WHERE id = ${facilityId} FOR UPDATE`;
    const owner = await tx.facilityPhoto.findMany({ where: { facilityId, source: "OWNER" }, select: { position: true } });
    if (owner.length >= PHOTO_LIMITS.maxOwnerPhotos) {
      throw new AppError("INVALID_STATE", `Limit ${PHOTO_LIMITS.maxOwnerPhotos} zdjęć na obiekt — usuń któreś, aby dodać nowe`, { reason: "PHOTO_LIMIT" });
    }
    const position = owner.reduce((m, p) => Math.max(m, p.position), -1) + 1;
    const created = await tx.facilityPhoto.create({
      data: {
        facilityId,
        source: "OWNER",
        bytes: new Uint8Array(file.bytes),
        sha256,
        mime: file.mime,
        width: file.width,
        height: file.height,
        alt: input.alt,
        caption: input.caption,
        position,
        createdById: user.id,
        createdAt: at,
      },
      select: PHOTO_LIST_SELECT,
    });
    await logEvent(tx, {
      facilityId,
      type: "PHOTO_ADDED",
      timestamp: at,
      actorId: user.id,
      message: `Dodano zdjęcie obiektu (${file.width}×${file.height})`,
      metadata: { photoId: created.id, mime: file.mime, bytes: file.bytes.length },
    });
    return created;
  });
  return toPhoto(row, facilityId);
}

async function loadPhoto(facilityId: string, photoId: string) {
  const p = await prisma.facilityPhoto.findUnique({ where: { id: photoId }, select: PHOTO_LIST_SELECT });
  // zdjęcie z innego obiektu = 404 (nie ujawniamy, że istnieje)
  if (!p || p.facilityId !== facilityId) throw err.notFound("Zdjęcie");
  return p;
}

export async function updatePhoto(
  user: User,
  facilityId: string,
  photoId: string,
  input: { hidden?: boolean; alt?: string; caption?: string | null },
  at: Date,
): Promise<C.FacilityPhoto> {
  await requirePhotoManager(user, facilityId);
  await loadPhoto(facilityId, photoId);
  const row = await prisma.facilityPhoto.update({
    where: { id: photoId },
    data: {
      ...(input.hidden !== undefined ? { hidden: input.hidden } : {}),
      ...(input.alt !== undefined ? { alt: input.alt } : {}),
      ...(input.caption !== undefined ? { caption: input.caption || null } : {}),
    },
    select: PHOTO_LIST_SELECT,
  });
  await logEvent(prisma, {
    facilityId,
    type: "PHOTO_UPDATED",
    timestamp: at,
    actorId: user.id,
    message: input.hidden === undefined ? "Zmieniono opis zdjęcia" : input.hidden ? "Ukryto zdjęcie" : "Przywrócono widoczność zdjęcia",
    metadata: { photoId, changes: Object.keys(input) },
  });
  return toPhoto(row, facilityId);
}

export async function deletePhoto(user: User, facilityId: string, photoId: string, at: Date): Promise<{ ok: true }> {
  await requirePhotoManager(user, facilityId);
  const p = await loadPhoto(facilityId, photoId);
  if (p.source !== "OWNER") throw new AppError("INVALID_STATE", "Zdjęcie zewnętrzne można tylko ukryć");
  await prisma.$transaction(async (tx) => {
    await tx.facilityPhoto.delete({ where: { id: photoId } });
    await logEvent(tx, { facilityId, type: "PHOTO_REMOVED", timestamp: at, actorId: user.id, message: "Usunięto zdjęcie zarządcy", metadata: { photoId } });
  });
  return { ok: true };
}

/** Kolejność ustawia się tylko dla zdjęć zarządcy; ids = dokładnie zbiór ich id (bez duplikatów). */
export async function reorderPhotos(user: User, facilityId: string, ids: string[], at: Date): Promise<FacilityPhotosResponse> {
  await requirePhotoManager(user, facilityId);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Facility" WHERE id = ${facilityId} FOR UPDATE`;
    const owner = await tx.facilityPhoto.findMany({ where: { facilityId, source: "OWNER" }, select: { id: true } });
    const set = new Set(owner.map((o) => o.id));
    const unique = new Set(ids);
    if (unique.size !== ids.length || ids.length !== set.size || ids.some((id) => !set.has(id))) {
      throw err.validation("Lista musi zawierać dokładnie wszystkie zdjęcia zarządcy tego obiektu", { reason: "REORDER_SET_MISMATCH" });
    }
    for (const [position, id] of ids.entries()) await tx.facilityPhoto.update({ where: { id }, data: { position } });
    await logEvent(tx, { facilityId, type: "PHOTOS_REORDERED", timestamp: at, actorId: user.id, message: "Zmieniono kolejność zdjęć", metadata: { ids } });
  });
  return { items: await itemsFor(facilityId, true), canManage: true };
}

/** „Przywróć zdjęcia zewnętrzne”: usuwa WSZYSTKIE zdjęcia zarządcy i odkrywa zewnętrzne — atomowo. */
export async function revertPhotos(user: User, facilityId: string, at: Date): Promise<FacilityPhotosResponse> {
  await requirePhotoManager(user, facilityId);
  await prisma.$transaction(async (tx) => {
    const removed = await tx.facilityPhoto.deleteMany({ where: { facilityId, source: "OWNER" } });
    const unhidden = await tx.facilityPhoto.updateMany({ where: { facilityId, source: { not: "OWNER" }, hidden: true }, data: { hidden: false } });
    await logEvent(tx, {
      facilityId,
      type: "PHOTOS_REVERTED",
      severity: "WARNING",
      timestamp: at,
      actorId: user.id,
      message: `Przywrócono zdjęcia zewnętrzne (usunięto ${removed.count} zdjęć zarządcy)`,
      metadata: { removed: removed.count, unhidden: unhidden.count },
    });
  });
  return { items: await itemsFor(facilityId, true), canManage: true };
}

/** Plik zdjęcia zarządcy (publiczny — id to nieodgadywalny cuid; ukryte też, bo podgląd w menedżerze). */
export async function photoFile(facilityId: string, photoId: string) {
  const p = await prisma.facilityPhoto.findUnique({
    where: { id: photoId },
    select: { facilityId: true, source: true, bytes: true, mime: true, sha256: true },
  });
  if (!p || p.facilityId !== facilityId || p.source !== "OWNER" || !p.bytes || !p.sha256) throw err.notFound("Zdjęcie");
  return { bytes: p.bytes, mime: p.mime, sha256: p.sha256 };
}
