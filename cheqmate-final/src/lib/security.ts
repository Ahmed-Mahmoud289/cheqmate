import type { NextRequest } from "next/server";

// ============================================================================
// 1. Sliding-Window Rate Limiter (per-IP, per-route)
// ============================================================================
const rateStore = new Map<string, number[]>();

export function checkRateLimit(
  req: NextRequest,
  routeKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";

  const key = `${routeKey}:${ip}`;
  const now = Date.now();
  const timestamps = (rateStore.get(key) || []).filter((ts) => now - ts < windowMs);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateStore.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  rateStore.set(key, timestamps);

  // Prevent unbounded memory growth on long-running instances
  if (rateStore.size > 5000) {
    const firstKey = rateStore.keys().next().value;
    if (firstKey) rateStore.delete(firstKey);
  }

  return { allowed: true, retryAfterSec: 0 };
}

// ============================================================================
// 2. Daily AI Spending / Usage Cap Guard
// ============================================================================
let dailyWindowDate = new Date().toISOString().slice(0, 10);
const dailyCounts: Record<string, number> = { scan: 0, assign: 0 };

export function checkDailySpendingCap(kind: "scan" | "assign"): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== dailyWindowDate) {
    dailyWindowDate = today;
    dailyCounts.scan = 0;
    dailyCounts.assign = 0;
  }

  const maxAllowed =
    kind === "scan"
      ? Number(process.env.MAX_DAILY_SCANS) || 250
      : Number(process.env.MAX_DAILY_ASSIGNS) || 600;

  if (dailyCounts[kind] >= maxAllowed) {
    return false;
  }

  dailyCounts[kind] += 1;
  return true;
}

// ============================================================================
// 3. CSRF / Same-Origin Verification for API Mutations
// ============================================================================
export function verifySameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (!origin || !host) return true; // Non-browser / direct server calls
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

// ============================================================================
// 4. Input Sanitization & XSS Protection
// ============================================================================
export function sanitizeString(input: unknown, maxLen = 200): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/[\u0000-\u001F\u007F]/g, " ") // Strip control chars
    .replace(/[<>]/g, "") // Neutralize HTML tag delimiters
    .trim()
    .slice(0, maxLen);
}

export function sanitizeAmount(input: unknown, max = 1_000_000): number {
  const n = Number(input);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, Math.round((n + Number.EPSILON) * 100) / 100);
}

// ============================================================================
// 5. Secure File Upload Validation (MIME + Size + Magic Bytes)
// ============================================================================
const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/x-m4a",
]);

const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // 4 MB

export function validateBase64Image(
  base64: string,
  mimeType: string
): { ok: true } | { ok: false; error: string } {
  const cleanMime = mimeType.toLowerCase().split(";")[0].trim();
  if (!ALLOWED_IMAGE_MIMES.has(cleanMime)) {
    return { ok: false, error: "Unsupported image format. Please upload a JPEG, PNG, or WebP photo." };
  }

  const approxBytes = Math.ceil((base64.length * 3) / 4);
  if (approxBytes === 0 || approxBytes > MAX_IMAGE_BYTES) {
    return { ok: false, error: "Image exceeds the 4 MB security limit." };
  }

  // Magic-byte signature check
  const head = Buffer.from(base64.slice(0, 32), "base64");
  const isJpeg = head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isPng =
    head.length >= 4 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isWebp =
    head.length >= 12 &&
    head.subarray(0, 4).toString("ascii") === "RIFF" &&
    head.subarray(8, 12).toString("ascii") === "WEBP";

  if (!isJpeg && !isPng && !isWebp) {
    return { ok: false, error: "File signature does not match a valid image." };
  }

  return { ok: true };
}

export function validateBase64Audio(
  base64: string,
  mimeType: string
): { ok: true } | { ok: false; error: string } {
  const cleanMime = mimeType.toLowerCase().split(";")[0].trim();
  if (!ALLOWED_AUDIO_MIMES.has(cleanMime)) {
    return { ok: false, error: "Unsupported audio format." };
  }
  const approxBytes = Math.ceil((base64.length * 3) / 4);
  if (approxBytes === 0 || approxBytes > MAX_AUDIO_BYTES) {
    return { ok: false, error: "Audio clip exceeds the 4 MB security limit." };
  }
  return { ok: true };
}
