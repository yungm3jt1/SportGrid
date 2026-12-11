/**
 * [v0.5] Ręczny parser nagłówków obrazów (bez zależności): rozpoznanie typu po magic bytes,
 * wymiary (JPEG SOFn, PNG IHDR, WEBP VP8/VP8L/VP8X) i usuwanie metadanych (EXIF/XMP z GPS).
 * Nie dekodujemy pikseli — wystarczy nagłówek, żeby odrzucić podróbki i absurdalne rozmiary.
 */

export type ImageMime = "image/jpeg" | "image/png" | "image/webp";

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function ascii(b: Uint8Array, at: number, len: number): string {
  let s = "";
  for (let i = 0; i < len && at + i < b.length; i++) s += String.fromCharCode(b[at + i]);
  return s;
}

const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u24le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);

/** Typ pliku z pierwszych bajtów — wygrywa z typem zadeklarowanym przez klienta. */
export function sniffImageMime(b: Uint8Array): ImageMime | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && PNG_SIG.every((v, i) => b[i] === v)) return "image/png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "image/webp";
  return null;
}

/** Markery SOFn niosące wymiary (bez DHT=C4, JPG=C8, DAC=CC). */
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  let i = 2;
  while (i + 3 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) {
      i += 1; // bajty wypełnienia
      continue;
    }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      i += 2;
      continue;
    }
    if (m === 0xd9 || m === 0xda) return null; // SOS/EOI przed SOFn — plik uszkodzony
    const len = u16be(b, i + 2);
    if (len < 2) return null;
    if (SOF.has(m)) {
      if (i + 9 > b.length) return null;
      return { height: u16be(b, i + 5), width: u16be(b, i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

function pngSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 24 || ascii(b, 12, 4) !== "IHDR") return null;
  return { width: u32be(b, 16), height: u32be(b, 20) };
}

function webpSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 30) return null;
  const chunk = ascii(b, 12, 4);
  if (chunk === "VP8 ") {
    // ramka kluczowa: 3 bajty nagłówka, kod startowy 9D 01 2A, potem 14-bitowe wymiary LE
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return { width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    if (b[20] !== 0x2f) return null;
    const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") return { width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
  return null;
}

export function imageSize(b: Uint8Array, mime: ImageMime): { width: number; height: number } | null {
  if (mime === "image/jpeg") return jpegSize(b);
  if (mime === "image/png") return pngSize(b);
  return webpSize(b);
}

/**
 * Prywatność: JPEG traci APP1 (EXIF/XMP — m.in. GPS), APP13 (IPTC/Photoshop) i komentarze COM,
 * PNG traci eXIf/tEXt/iTXt/zTXt, WEBP traci chunki EXIF i „XMP ” (z poprawką flag VP8X i rozmiaru RIFF).
 * WEBP też musi być czyszczony: menedżer wysyła go bez przekodowania, gdy mieści się w limitach,
 * a API można wywołać z pominięciem przeglądarki.
 * Uwaga: bez EXIF przepada też orientacja — menedżer zdjęć w przeglądarce przekodowuje obraz z
 * `imageOrientation: "from-image"`, więc piksele są już obrócone.
 */
export function stripImageMetadata(b: Uint8Array, mime: ImageMime): Uint8Array {
  if (mime === "image/jpeg") return stripJpeg(b);
  if (mime === "image/png") return stripPng(b);
  return stripWebp(b);
}

function stripJpeg(b: Uint8Array): Uint8Array {
  const out: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i + 3 < b.length) {
    if (b[i] !== 0xff) break;
    const m = b[i + 1];
    if (m === 0xff) {
      i += 1;
      continue;
    }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      out.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (m === 0xda || m === 0xd9) break; // od SOS dane entropijne kopiujemy bez zmian
    const len = u16be(b, i + 2);
    const end = Math.min(b.length, i + 2 + len);
    if (m !== 0xe1 && m !== 0xed && m !== 0xfe) out.push(b.subarray(i, end));
    i = end;
  }
  out.push(b.subarray(i));
  return concat(out);
}

const PNG_DROP = new Set(["eXIf", "tEXt", "iTXt", "zTXt"]);

function stripPng(b: Uint8Array): Uint8Array {
  const out: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = u32be(b, i);
    const type = ascii(b, i + 4, 4);
    const end = Math.min(b.length, i + 12 + len);
    // całe chunki (z CRC) — pozostałych CRC nie trzeba przeliczać
    if (!PNG_DROP.has(type)) out.push(b.subarray(i, end));
    i = end;
    if (type === "IEND") break;
  }
  if (i < b.length) out.push(b.subarray(i));
  return concat(out);
}

const WEBP_DROP = new Set(["EXIF", "XMP "]);
/** Flagi VP8X: bit 3 = EXIF, bit 2 = XMP — po usunięciu chunków dekoder nie może ich szukać. */
const VP8X_META_FLAGS = 0x08 | 0x04;
const u32le = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

function stripWebp(b: Uint8Array): Uint8Array {
  if (b.length < 20) return b;
  const parts: Uint8Array[] = [b.subarray(0, 12)];
  let at = 12; // pozycja w pliku wynikowym
  let vp8x = -1;
  let dropped = false;
  let i = 12;
  while (i + 8 <= b.length) {
    const type = ascii(b, i, 4);
    const len = u32le(b, i + 4);
    // chunki są wyrównane do parzystej długości (bajt wypełnienia nie wlicza się do len)
    const end = Math.min(b.length, i + 8 + len + (len & 1));
    if (WEBP_DROP.has(type)) dropped = true;
    else {
      if (type === "VP8X") vp8x = at;
      parts.push(b.subarray(i, end));
      at += end - i;
    }
    i = end;
  }
  if (!dropped) return b;
  if (i < b.length) parts.push(b.subarray(i));
  const out = concat(parts);
  const riff = out.length - 8;
  out[4] = riff & 0xff;
  out[5] = (riff >>> 8) & 0xff;
  out[6] = (riff >>> 16) & 0xff;
  out[7] = (riff >>> 24) & 0xff;
  if (vp8x >= 0 && vp8x + 8 < out.length) out[vp8x + 8] &= ~VP8X_META_FLAGS;
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const res = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    res.set(p, o);
    o += p.length;
  }
  return res;
}
