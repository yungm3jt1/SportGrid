import { route } from "@/server/http";
import { photoFile } from "@/server/services/photos";

export const dynamic = "force-dynamic";

/**
 * [v0.5] Publiczny plik zdjęcia zarządcy. URL zawiera ?v=<sha8>, a treść jest niezmienna → cache „immutable”.
 * CSP + sandbox + nosniff: nawet podrobiony plik otwarty bezpośrednio nie wykona skryptu w naszym originie.
 */
export const GET = route<{ id: string; photoId: string }>(async (req, { id, photoId }) => {
  const f = await photoFile(id, photoId);
  const etag = `"${f.sha256}"`;
  const headers: Record<string, string> = {
    "Cache-Control": "public, max-age=31536000, immutable",
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    "Content-Disposition": "inline",
  };
  const inm = req.headers.get("if-none-match");
  if (inm && inm.split(",").some((t) => t.trim().replace(/^W\//, "") === etag || t.trim() === "*")) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(new Uint8Array(f.bytes), {
    status: 200,
    headers: { ...headers, "Content-Type": f.mime, "Content-Length": String(f.bytes.length) },
  });
});
