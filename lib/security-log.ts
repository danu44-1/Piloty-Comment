import "server-only";

export type JenisPeristiwaKeamanan =
  | "auth.login.failed"
  | "auth.login.rate_limited"
  | "auth.role.changed"
  | "access.unauthenticated"
  | "access.forbidden"
  | "access.csrf_rejected";

export interface DetailPeristiwaKeamanan {
  rute?: string;
  userId?: string;
  peran?: string;
  targetId?: string;
  alasan?: string;
  origin?: string;
  status?: number;
}

/**
 * Pencatatan peristiwa keamanan terstruktur (OWASP A09:2025).
 * Sengaja tidak menerima atau mencatat kata sandi, token, cookie, maupun kunci API.
 */
export function catatPeristiwaKeamanan(
  peristiwa: JenisPeristiwaKeamanan,
  detail: DetailPeristiwaKeamanan = {},
) {
  const entri = {
    level: peristiwa === "auth.role.changed" ? "info" : "warn",
    kategori: "security",
    peristiwa,
    waktu: new Date().toISOString(),
    ...detail,
  };

  if (entri.level === "info") {
    console.info(JSON.stringify(entri));
  } else {
    console.warn(JSON.stringify(entri));
  }
}
