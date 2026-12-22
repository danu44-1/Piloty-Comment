import "server-only";
import { createHash } from "node:crypto";

export type JenisPeristiwaKeamanan =
  | "auth.login.success"
  | "auth.login.failed"
  | "auth.login.rate_limited"
  | "auth.role.changed"
  | "access.unauthenticated"
  | "access.forbidden"
  | "access.denied"
  | "access.csrf_rejected"
  | "crypto.bundle.exported"
  | "crypto.bundle.verified"
  | "crypto.bundle.rejected"
  | "crypto.key.rotated"
  | "crypto.key.revoked";

export interface DetailPeristiwaKeamanan {
  rute?: string;
  ip?: string;
  account?: string;
  userId?: string;
  peran?: string;
  targetId?: string;
  alasan?: string;
  origin?: string;
  status?: number;
}

const FIELD_TERLARANG = new Set([
  "password",
  "kataSandi",
  "token",
  "cookie",
  "secret",
  "authorization",
  "privatekey",
  "privatekeyhex",
  "seed",
]);

/**
 * Menyamarkan identitas akun (email) menjadi hash SHA-256 pendek (12 hex)
 * agar data pribadi tidak pernah tertulis mentah ke dalam log (UU PDP & OWASP A09).
 */
export function samarkanAkun(email?: string | null): string | undefined {
  const normal = email?.trim().toLowerCase();
  if (!normal) return undefined;
  return createHash("sha256").update(normal).digest("hex").slice(0, 12);
}

/**
 * Mengekstrak alamat IP klien dari header reverse proxy secara defensif.
 */
export function ekstrakIpKlien(hdrs: Pick<Headers, "get">): string {
  const forwarded = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = hdrs.get("x-real-ip")?.trim();
  return forwarded || realIp || "unknown";
}

/**
 * Pencatatan peristiwa keamanan terstruktur dalam JSON UTC (OWASP A09:2025).
 * Sengaja tidak menerima atau mencatat kata sandi, token, cookie, maupun kunci API.
 */
export function catatPeristiwaKeamanan(
  peristiwa: JenisPeristiwaKeamanan,
  detail: DetailPeristiwaKeamanan = {},
) {
  const bersih: Record<string, unknown> = {};
  for (const [kunci, nilai] of Object.entries(detail)) {
    if (nilai !== undefined && !FIELD_TERLARANG.has(kunci.toLowerCase())) {
      bersih[kunci] = nilai;
    }
  }

  const waktuIso = new Date().toISOString();
  const level =
    peristiwa === "auth.role.changed" ||
    peristiwa === "auth.login.success" ||
    peristiwa === "crypto.bundle.exported" ||
    peristiwa === "crypto.bundle.verified" ||
    peristiwa === "crypto.key.rotated"
      ? "info"
      : "warn";

  const entri = {
    time: waktuIso,
    waktu: waktuIso,
    level,
    kategori: "security",
    event: peristiwa,
    peristiwa,
    ...bersih,
  };

  if (level === "info") {
    console.info(JSON.stringify(entri));
  } else {
    console.warn(JSON.stringify(entri));
  }
}
