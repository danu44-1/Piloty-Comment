import "server-only";
import { NextResponse } from "next/server";
import { responProblemDetails } from "@/lib/api/problem-details";
import { catatPeristiwaKeamanan, ekstrakIpKlien } from "@/lib/security-log";

/**
 * Proteksi CSRF berbasis pemeriksaan Origin / Sec-Fetch-Site untuk Route Handler
 * mutasi (POST/PATCH/DELETE) yang menggunakan autentikasi cookie (OWASP A01:2025).
 *
 * - Menolak permintaan lintas asal (Origin tidak cocok dengan Host atau URL tidak valid).
 * - Menolak header Sec-Fetch-Site: cross-site.
 * - Mengizinkan permintaan same-origin dan panggilan non-browser tanpa header Origin.
 */
export function tolakAsalLain(
  request: Request,
  pathname?: string,
): NextResponse | null {
  const instance = pathname ?? new URL(request.url).pathname;
  const ip = ekstrakIpKlien(request.headers);
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    catatPeristiwaKeamanan("access.csrf_rejected", {
      rute: instance,
      ip,
      alasan: "sec-fetch-site=cross-site",
      status: 403,
    });
    return responProblemDetails({
      type: "https://api.piloty.test/errors/csrf-origin-mismatch",
      title: "Forbidden",
      status: 403,
      detail: "Asal permintaan lintas situs tidak diizinkan.",
      instance,
    });
  }

  const origin = request.headers.get("origin");
  if (!origin) {
    return null;
  }

  const hostHeader =
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    new URL(request.url).host;

  try {
    const parsedOrigin = new URL(origin);
    if (
      (parsedOrigin.protocol !== "http:" &&
        parsedOrigin.protocol !== "https:") ||
      parsedOrigin.host !== hostHeader
    ) {
      catatPeristiwaKeamanan("access.csrf_rejected", {
        rute: instance,
        ip,
        origin,
        alasan: "origin-host-mismatch",
        status: 403,
      });
      return responProblemDetails({
        type: "https://api.piloty.test/errors/csrf-origin-mismatch",
        title: "Forbidden",
        status: 403,
        detail: "Asal permintaan (Origin) tidak cocok dengan host aplikasi.",
        instance,
      });
    }
  } catch {
    catatPeristiwaKeamanan("access.csrf_rejected", {
      rute: instance,
      ip,
      origin,
      alasan: "malformed-origin",
      status: 403,
    });
    return responProblemDetails({
      type: "https://api.piloty.test/errors/csrf-origin-mismatch",
      title: "Forbidden",
      status: 403,
      detail: "Header Origin tidak valid dan ditolak demi keamanan CSRF.",
      instance,
    });
  }

  return null;
}
