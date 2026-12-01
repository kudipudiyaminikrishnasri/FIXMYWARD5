/** Small, dependency-free helpers shared by every module. */
import { LIMITS } from "./config.js";

export class AppError extends Error {
  /** @param {string} message user-facing message  @param {string} [code] machine-readable code */
  constructor(message, code = "APP_ERROR") {
    super(message);
    this.name = "AppError";
    this.code = code;
  }
}

export class ValidationError extends AppError {
  /** @param {Object<string,string>} errors map of field name to message */
  constructor(errors, message = "Please fix the highlighted fields.") {
    super(message, "VALIDATION");
    this.name = "ValidationError";
    this.errors = errors;
  }
}

const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" };

/** Escape any value for safe insertion into HTML text or attribute context. */
export function esc(value) {
  return String(value ?? "").replace(/[&<>"'`]/g, (c) => HTML_ESCAPES[c]);
}

/** Trim, Unicode-normalise, drop control characters and collapse whitespace. */
export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

const STOP_WORDS = new Set("the a an and or of at near on in to for is are was with by from this that has have not no road street main cross".split(" "));

/** Lower-case word tokens without stop words; used for duplicate detection. */
export function tokenize(text) {
  return new Set(
    String(text ?? "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP_WORDS.has(w)),
  );
}

/** Only accept image data-URLs this app produced itself (re-encoded JPEGs of sane size). */
export function isSafePhoto(src) {
  return (
    typeof src === "string" &&
    src.length < LIMITS.maxPhotoDataUrlLength &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(src)
  );
}

/** Constant-time string comparison to avoid timing leaks on credential checks. */
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Defuse spreadsheet formula injection when exporting CSV. */
export function csvCell(value) {
  let s = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}
