import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { config } from "./config";

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Token sesji / urządzenia: 32 bajty losowe, base64url */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Kod biletu: 10 znaków z alfabetu bez znaków mylących (CSPRNG) */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newTicketCode(): string {
  let out = "";
  for (let i = 0; i < 10; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${out.slice(0, 5)}-${out.slice(5)}`;
}

export function hmacCode(code: string): string {
  return createHmac("sha256", config.ticketHmacSecret).update(code).digest("hex");
}

export function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** AES-256-GCM: iv.tag.ciphertext (base64url) */
export function encryptCode(code: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", config.ticketEncKey, iv);
  const ct = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, ct].map((b) => b.toString("base64url")).join(".");
}

export function decryptCode(payload: string): string {
  const [iv, tag, ct] = payload.split(".").map((s) => Buffer.from(s, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", config.ticketEncKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}
