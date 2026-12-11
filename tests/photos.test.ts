/**
 * [v0.5] Zdjęcia obiektów: RBAC (OPERATOR dowolny obiekt, SCHOOL tylko swój), walidacja pliku
 * (magic bytes, rozmiar, wymiary), usuwanie EXIF, kolejność (zarządca przed zewnętrznymi), reorder, revert,
 * nagłówki pliku (ETag/304, CSP, nosniff). Baza testowa; pilot z seeda bez zmian.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { resetRateLimits } from "@/server/auth";
import { PHOTO_LIMITS } from "@/lib/contracts/domain";
import * as list from "@/app/api/v1/facilities/[id]/photos/route";
import * as one from "@/app/api/v1/facilities/[id]/photos/[photoId]/route";
import * as raw from "@/app/api/v1/facilities/[id]/photos/[photoId]/raw/route";
import * as order from "@/app/api/v1/facilities/[id]/photos/order/route";
import * as revert from "@/app/api/v1/facilities/[id]/photos/revert/route";
import * as facilities from "@/app/api/v1/facilities/route";
import { call, login, seedTestDb } from "./helpers";

const OP = "operator-01";
const SCHOOL5 = "school-05-admin"; // szkoła pool-01
const RES = "res-001";
const POOL = "pool-01";
const PITCH = "pitch-01";

// ---------- minimalne pliki (tylko nagłówki — serwer nie dekoduje pikseli) ----------

const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const le24 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff];
const str = (s: string) => [...s].map((c) => c.charCodeAt(0));

function jpeg(width: number, height: number, withExif = true): Uint8Array {
  const exifPayload = [...str("Exif\0\0"), ...str("GPS 51.25 22.57 secret")];
  const app1 = withExif ? [0xff, 0xe1, ...be16(exifPayload.length + 2), ...exifPayload] : [];
  const iptc = [...str("Photoshop 3.0\0"), 1, 2, 3];
  const app13 = [0xff, 0xed, ...be16(iptc.length + 2), ...iptc];
  const app0 = [0xff, 0xe0, ...be16(16), ...str("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof0 = [0xff, 0xc0, ...be16(17), 8, ...be16(height), ...be16(width), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const sos = [0xff, 0xda, ...be16(12), 3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0];
  const data = [0x12, 0x34, 0x56, 0x78, 0x9a];
  return new Uint8Array([0xff, 0xd8, ...app0, ...app1, ...app13, ...sof0, ...sos, ...data, 0xff, 0xd9]);
}

function png(width: number, height: number): Uint8Array {
  const ihdr = [...be32(13), ...str("IHDR"), ...be32(width), ...be32(height), 8, 2, 0, 0, 0, 0, 0, 0, 0];
  const meta = str("GPS\0leak1"); // 9 bajtów danych + CRC (serwer go nie weryfikuje)
  const text = [...be32(meta.length), ...str("tEXt"), ...meta, 0, 0, 0, 0];
  const iend = [...be32(0), ...str("IEND"), 0xae, 0x42, 0x60, 0x82];
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...ihdr, ...text, ...iend]);
}

function webp(width: number, height: number): Uint8Array {
  const vp8x = [...str("VP8X"), 10, 0, 0, 0, 0, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)];
  const size = 4 + vp8x.length;
  return new Uint8Array([...str("RIFF"), size & 0xff, (size >> 8) & 0xff, 0, 0, ...str("WEBP"), ...vp8x]);
}

/** WEBP z VP8X (flagi EXIF+XMP) i chunkami EXIF / „XMP ” niosącymi „GPS”. */
function webpWithMeta(width: number, height: number): Uint8Array {
  const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
  const vp8x = [...str("VP8X"), ...le32(10), 0x0c, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)];
  const exifData = str("Exif GPS secret"); // 15 B → bajt wypełnienia
  const exif = [...str("EXIF"), ...le32(exifData.length), ...exifData, 0];
  const xmpData = str("<x>GPS secret</x>");
  const xmp = [...str("XMP "), ...le32(xmpData.length), ...xmpData, 0];
  const body = [...str("WEBP"), ...vp8x, ...exif, ...xmp];
  return new Uint8Array([...str("RIFF"), ...le32(body.length), ...body]);
}

function hasSeq(b: Uint8Array, seq: number[]): boolean {
  outer: for (let i = 0; i + seq.length <= b.length; i++) {
    for (let j = 0; j < seq.length; j++) if (b[i + j] !== seq[j]) continue outer;
    return true;
  }
  return false;
}

async function upload(
  facilityId: string,
  bytes: Uint8Array,
  opts: { as?: string; type?: string; alt?: string; caption?: string } = {},
): Promise<{ status: number; body: any }> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)], { type: opts.type ?? "image/jpeg" }), "zdjecie");
  form.append("alt", opts.alt ?? "Widok obiektu");
  if (opts.caption !== undefined) form.append("caption", opts.caption);
  const headers: Record<string, string> = {};
  if (opts.as) headers.authorization = `Bearer ${await login(opts.as)}`;
  const req = new Request(`http://test/api/v1/facilities/${facilityId}/photos`, { method: "POST", headers, body: form });
  const res = await list.POST(req, { params: Promise.resolve({ id: facilityId }) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function getRaw(facilityId: string, photoId: string, headers: Record<string, string> = {}) {
  const req = new Request(`http://test/api/v1/facilities/${facilityId}/photos/${photoId}/raw`, { headers });
  const res = await raw.GET(req, { params: Promise.resolve({ id: facilityId, photoId }) });
  return { status: res.status, headers: res.headers, bytes: new Uint8Array(await res.arrayBuffer()) };
}

const photos = (id: string, opts: { as?: string; all?: boolean } = {}) =>
  call(list.GET, { params: { id }, as: opts.as, query: opts.all ? { all: "1" } : {} });

beforeAll(async () => {
  await seedTestDb();
});
beforeEach(() => resetRateLimits());

describe("zdjęcia obiektów — RBAC", () => {
  it("lista publiczna: pilot bez zdjęć, canManage tylko dla zarządcy", async () => {
    const anon = await photos(POOL);
    expect(anon.status).toBe(200);
    expect(anon.headers.get("cache-control")).toBe("no-store");
    expect(anon.body).toEqual({ items: [], canManage: false });
    expect((await photos(POOL, { as: RES })).body.canManage).toBe(false);
    expect((await photos(POOL, { as: SCHOOL5 })).body.canManage).toBe(true);
    expect((await photos(PITCH, { as: SCHOOL5 })).body.canManage).toBe(false);
    expect((await photos(PITCH, { as: OP })).body.canManage).toBe(true);
    expect((await photos("nie-ma-takiego")).status).toBe(404);
  });

  it("?all=1: anonim 401, mieszkaniec 403, szkoła cudzego obiektu 403, zarządca 200", async () => {
    expect((await photos(POOL, { all: true })).status).toBe(401);
    expect((await photos(POOL, { all: true, as: RES })).status).toBe(403);
    expect((await photos(PITCH, { all: true, as: SCHOOL5 })).status).toBe(403);
    expect((await photos(POOL, { all: true, as: SCHOOL5 })).status).toBe(200);
    expect((await photos(POOL, { all: true, as: OP })).status).toBe(200);
  });

  it("wgrywanie: anonim 401, mieszkaniec 403, SCHOOL school-05 na pool-01 201, na pitch-01 403, OPERATOR 201", async () => {
    expect((await upload(POOL, jpeg(800, 600))).status).toBe(401);
    expect((await upload(POOL, jpeg(800, 600), { as: RES })).status).toBe(403);
    const school = await upload(POOL, jpeg(800, 600), { as: SCHOOL5 });
    expect(school.status).toBe(201);
    expect(school.body).toMatchObject({ facilityId: POOL, source: "OWNER", width: 800, height: 600, alt: "Widok obiektu", attribution: null, hidden: false });
    expect(school.body.url).toMatch(new RegExp(`^/api/v1/facilities/${POOL}/photos/${school.body.id}/raw\\?v=[0-9a-f]{8}$`));
    expect((await upload(PITCH, jpeg(800, 600), { as: SCHOOL5 })).status).toBe(403);
    const op = await upload(PITCH, jpeg(640, 480), { as: OP });
    expect(op.status).toBe(201);
    // PATCH/DELETE też wymagają zarządcy
    expect((await call(one.PATCH, { method: "PATCH", params: { id: PITCH, photoId: op.body.id }, body: { hidden: true }, as: SCHOOL5 })).status).toBe(403);
    expect((await call(one.DELETE, { method: "DELETE", params: { id: PITCH, photoId: op.body.id }, as: RES })).status).toBe(403);
    expect((await call(one.DELETE, { method: "DELETE", params: { id: PITCH, photoId: op.body.id } })).status).toBe(401);
    expect((await call(one.DELETE, { method: "DELETE", params: { id: PITCH, photoId: op.body.id }, as: OP })).status).toBe(200);
  });
});

describe("zdjęcia obiektów — walidacja pliku", () => {
  it("PNG i WEBP: typ i wymiary z nagłówka", async () => {
    const p = await upload(POOL, png(1024, 768), { as: OP, type: "image/png" });
    expect(p.status).toBe(201);
    expect(p.body).toMatchObject({ width: 1024, height: 768 });
    const w = await upload(POOL, webp(1200, 900), { as: OP, type: "image/webp" });
    expect(w.status).toBe(201);
    expect(w.body).toMatchObject({ width: 1200, height: 900 });
    const r = await getRaw(POOL, p.body.id);
    expect(r.headers.get("content-type")).toBe("image/png");
    // tEXt (metadane) usunięte, IHDR/IEND zostają
    expect(hasSeq(r.bytes, str("tEXt"))).toBe(false);
    expect(hasSeq(r.bytes, str("IHDR"))).toBe(true);
  });

  it("WEBP: chunki EXIF i XMP usunięte, flagi VP8X i rozmiar RIFF poprawione", async () => {
    const src = webpWithMeta(1000, 700);
    const up = await upload(POOL, src, { as: OP, type: "image/webp" });
    expect(up.status).toBe(201);
    expect(up.body).toMatchObject({ width: 1000, height: 700 });
    const r = await getRaw(POOL, up.body.id);
    expect(r.headers.get("content-type")).toBe("image/webp");
    expect(hasSeq(r.bytes, str("secret"))).toBe(false);
    expect(hasSeq(r.bytes, str("EXIF"))).toBe(false);
    expect(hasSeq(r.bytes, str("XMP "))).toBe(false);
    const riff = r.bytes[4] | (r.bytes[5] << 8) | (r.bytes[6] << 16) | (r.bytes[7] << 24);
    expect(riff).toBe(r.bytes.length - 8);
    expect(r.bytes[20] & 0x0c).toBe(0); // flagi EXIF/XMP w VP8X wyzerowane
    // sprzątamy, żeby nie zmieniać liczników w kolejnych testach (limit 12, kolejność)
    await prisma.facilityPhoto.delete({ where: { id: up.body.id } });
  });

  it("niezgodne magic bytes, GIF, za małe wymiary i brak alt → 422", async () => {
    const mismatch = await upload(POOL, jpeg(800, 600), { as: OP, type: "image/png" });
    expect(mismatch.status).toBe(422);
    expect(mismatch.body.error.details.reason).toBe("MIME_MISMATCH");
    const gif = await upload(POOL, new Uint8Array([...str("GIF89a"), 1, 0, 1, 0, 0, 0, 0]), { as: OP, type: "image/gif" });
    expect(gif.status).toBe(422);
    expect(gif.body.error.details.reason).toBe("UNSUPPORTED_TYPE");
    const small = await upload(POOL, jpeg(150, 150), { as: OP });
    expect(small.status).toBe(422);
    expect(small.body.error.details.reason).toBe("BAD_DIMENSIONS");
    expect((await upload(POOL, jpeg(800, 600), { as: OP, alt: "  " })).status).toBe(422);
  });

  it("plik 5 MB + 1 B → 413", async () => {
    const big = new Uint8Array(PHOTO_LIMITS.maxBytes + 1);
    big.set(jpeg(800, 600));
    const r = await upload(POOL, big, { as: OP });
    expect(r.status).toBe(413);
    expect(r.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("EXIF/XMP (APP1) i IPTC (APP13) usunięte; plik z nagłówkami cache, ETag i 304", async () => {
    const src = jpeg(900, 600);
    expect(hasSeq(src, [0xff, 0xe1])).toBe(true);
    const up = await upload(POOL, src, { as: SCHOOL5 });
    expect(up.status).toBe(201);
    const r = await getRaw(POOL, up.body.id);
    expect(r.status).toBe(200);
    expect(hasSeq(r.bytes, [0xff, 0xe1])).toBe(false);
    expect(hasSeq(r.bytes, [0xff, 0xed])).toBe(false);
    expect(hasSeq(r.bytes, str("secret"))).toBe(false);
    expect([...r.bytes.slice(0, 2)]).toEqual([0xff, 0xd8]);
    expect(hasSeq(r.bytes, [0xff, 0xc0])).toBe(true);
    expect(r.headers.get("content-type")).toBe("image/jpeg");
    expect(r.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toContain("sandbox");
    expect(r.headers.get("content-disposition")).toBe("inline");
    const etag = r.headers.get("etag")!;
    expect(etag).toMatch(/^"[0-9a-f]{64}"$/);
    expect(up.body.url).toContain(`?v=${etag.slice(1, 9)}`);
    const again = await getRaw(POOL, up.body.id, { "if-none-match": etag });
    expect(again.status).toBe(304);
    expect(again.bytes.length).toBe(0);
    // obcy obiekt w URL → 404
    expect((await getRaw(PITCH, up.body.id)).status).toBe(404);
  });

  it("limit 12 zdjęć zarządcy: 13. → 409", async () => {
    const have = await prisma.facilityPhoto.count({ where: { facilityId: POOL, source: "OWNER" } });
    for (let i = have; i < PHOTO_LIMITS.maxOwnerPhotos; i++) expect((await upload(POOL, jpeg(400 + i, 300), { as: OP })).status).toBe(201);
    const r = await upload(POOL, jpeg(800, 600), { as: OP });
    expect(r.status).toBe(409);
    expect(r.body.error.details.reason).toBe("PHOTO_LIMIT");
  });
});

describe("zdjęcia obiektów — kolejność, ukrywanie, revert", () => {
  const F = "hall-01";
  let ext: { id: string };
  let owner: string[] = [];

  beforeAll(async () => {
    ext = await prisma.facilityPhoto.create({
      data: {
        facilityId: F,
        source: "WIKIMEDIA",
        externalKey: "commons:test-1",
        url: "https://upload.wikimedia.org/test.jpg",
        mime: "image/jpeg",
        width: 1280,
        height: 960,
        alt: "Zdjęcie z Commons",
        author: "Autor Testowy",
        licence: "CC BY-SA 4.0",
        licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Test.jpg",
        position: 0,
      },
    });
  });

  it("zewnętrzne z atrybucją; okładka w katalogu; zdjęcia zarządcy zawsze przed zewnętrznymi", async () => {
    const before = await photos(F);
    expect(before.body.items).toHaveLength(1);
    expect(before.body.items[0]).toMatchObject({ source: "WIKIMEDIA", url: "https://upload.wikimedia.org/test.jpg", attribution: { author: "Autor Testowy", licence: "CC BY-SA 4.0" } });
    for (const w of [700, 800, 900]) owner.push((await upload(F, jpeg(w, 500), { as: OP })).body.id);
    const after = await photos(F);
    expect(after.body.items.map((p: any) => p.id)).toEqual([...owner, ext.id]);
    const cat = await call(facilities.GET);
    const hall = cat.body.items.find((f: any) => f.id === F);
    expect(hall.cover.id).toBe(owner[0]);
    expect(hall.origin).toEqual({ source: "PILOT", osmRef: null, osmUrl: null, dataNote: null, addressVerified: true });
    expect(hall.shortName).toBeNull();
    // katalog nigdy nie zawiera pliku
    expect(JSON.stringify(cat.body)).not.toContain("bytes");
  });

  it("reorder: tylko dokładny zbiór zdjęć zarządcy; pozycje 0..n−1", async () => {
    const bad = [
      [owner[0], owner[1]],
      [...owner, ext.id],
      [owner[0], owner[0], owner[1]],
      [...owner, "obce-id"],
    ];
    for (const ids of bad) expect((await call(order.POST, { params: { id: F }, body: { ids }, as: OP })).status).toBe(422);
    const rev = [...owner].reverse();
    const r = await call(order.POST, { params: { id: F }, body: { ids: rev }, as: OP });
    expect(r.status).toBe(200);
    expect(r.body.items.map((p: any) => p.id)).toEqual([...rev, ext.id]);
    expect(r.body.items.slice(0, 3).map((p: any) => p.position)).toEqual([0, 1, 2]);
    expect((await call(order.POST, { params: { id: F }, body: { ids: rev }, as: SCHOOL5 })).status).toBe(403);
    owner = rev;
  });

  it("ukrycie zewnętrznego: znika publicznie, widoczne przy ?all=1; zewnętrznego nie da się usunąć", async () => {
    const h = await call(one.PATCH, { method: "PATCH", params: { id: F, photoId: ext.id }, body: { hidden: true }, as: OP });
    expect(h.status).toBe(200);
    expect(h.body.hidden).toBe(true);
    expect((await photos(F)).body.items.map((p: any) => p.id)).not.toContain(ext.id);
    const all = await photos(F, { as: OP, all: true });
    expect(all.body.items.find((p: any) => p.id === ext.id).hidden).toBe(true);
    expect((await call(one.DELETE, { method: "DELETE", params: { id: F, photoId: ext.id }, as: OP })).status).toBe(409);
    // zdjęcie innego obiektu → 404
    expect((await call(one.PATCH, { method: "PATCH", params: { id: POOL, photoId: ext.id }, body: { hidden: false }, as: OP })).status).toBe(404);
    // nieznane pole → 422 (.strict)
    expect((await call(one.PATCH, { method: "PATCH", params: { id: F, photoId: ext.id }, body: { url: "x" }, as: OP })).status).toBe(422);
    const alt = await call(one.PATCH, { method: "PATCH", params: { id: F, photoId: owner[0] }, body: { alt: "Nowy opis", caption: "Wejście" }, as: OP });
    expect(alt.body).toMatchObject({ alt: "Nowy opis", caption: "Wejście" });
  });

  it("revert: usuwa wszystkie zdjęcia zarządcy i odkrywa zewnętrzne", async () => {
    expect((await call(revert.POST, { params: { id: F }, body: {}, as: OP })).status).toBe(422);
    const r = await call(revert.POST, { params: { id: F }, body: { confirm: true }, as: OP });
    expect(r.status).toBe(200);
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0]).toMatchObject({ id: ext.id, hidden: false });
    expect(await prisma.facilityPhoto.count({ where: { facilityId: F, source: "OWNER" } })).toBe(0);
    const ev = await prisma.event.findMany({ where: { facilityId: F, type: { startsWith: "PHOTO" } }, select: { type: true } });
    expect(new Set(ev.map((e) => e.type))).toEqual(new Set(["PHOTO_ADDED", "PHOTO_UPDATED", "PHOTOS_REORDERED", "PHOTOS_REVERTED"]));
  });
});
