import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import {
  galatQueryRusak,
  galatServer,
  galatTerlarang,
  galatTidakTerautentikasi,
  galatValidasiZod,
} from "@/lib/api/problem-details";
import { catatPeristiwaKeamanan, ekstrakIpKlien } from "@/lib/security-log";
import { skemaChannelQuery } from "@/lib/scheme/api-crypto";
import { runArchiveAuditFromDb } from "@/lib/crypto/service";

/**
 * GET /api/v1/crypto/audit
 * Fitur Bagian B: Menjalankan pemeriksaan audit tahan manipulasi atas seluruh arsip
 * paket aturan moderasi terhadap registri kunci berversi (SAH / RUSAK / CELAH / MENCURIGAKAN).
 * Khusus ADMIN (izin: crypto:audit-lihat).
 */
export async function GET(request: Request) {
  let pathname = "/api/v1/crypto/audit";
  let searchParams: Record<string, string>;

  try {
    decodeURIComponent(request.url);
    const parsedUrl = new URL(request.url);
    pathname = parsedUrl.pathname;
    searchParams = Object.fromEntries(parsedUrl.searchParams.entries());
  } catch {
    return galatQueryRusak(pathname);
  }

  const p = await ambilSesi();
  if (!p) {
    catatPeristiwaKeamanan("access.unauthenticated", {
      rute: pathname,
      ip: ekstrakIpKlien(request.headers),
      status: 401,
    });
    return galatTidakTerautentikasi("Silakan masuk terlebih dahulu.", pathname);
  }
  if (!boleh(p, "crypto:audit-lihat")) {
    catatPeristiwaKeamanan("access.forbidden", {
      rute: pathname,
      ip: ekstrakIpKlien(request.headers),
      userId: p.id,
      peran: p.peran,
      alasan: "akses-audit-kripto-tanpa-izin",
      status: 403,
    });
    return galatTerlarang("Hanya ADMIN yang berhak menjalankan audit kriptografi.", pathname);
  }

  const parsed = skemaChannelQuery.safeParse(searchParams);
  if (!parsed.success) {
    return galatValidasiZod(parsed.error, pathname);
  }

  try {
    const report = await runArchiveAuditFromDb(parsed.data.channelId);
    return NextResponse.json({ data: report }, { status: 200 });
  } catch (error) {
    console.error("GET /api/v1/crypto/audit error:", error);
    return galatServer("Gagal menjalankan audit arsip kriptografi.", pathname);
  }
}
