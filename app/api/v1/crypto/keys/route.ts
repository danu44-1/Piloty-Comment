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
import {
  DEFAULT_CHANNEL_ID,
  ensureActiveSigningKey,
  getWorkerPublicInfo,
  listRegistryKeys,
} from "@/lib/crypto/service";

/**
 * GET /api/v1/crypto/keys
 * Mengembalikan daftar kunci publik berversi (registri) dan kunci publik X25519 worker.
 * TIDAK pernah mengembalikan kunci privat. Khusus ADMIN (izin: crypto:kunci-kelola).
 */
export async function GET(request: Request) {
  let pathname = "/api/v1/crypto/keys";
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
  if (!boleh(p, "crypto:kunci-kelola")) {
    catatPeristiwaKeamanan("access.forbidden", {
      rute: pathname,
      ip: ekstrakIpKlien(request.headers),
      userId: p.id,
      peran: p.peran,
      alasan: "akses-registri-kunci-tanpa-izin",
      status: 403,
    });
    return galatTerlarang("Hanya ADMIN yang berhak melihat registri kunci.", pathname);
  }

  const parsed = skemaChannelQuery.safeParse(searchParams);
  if (!parsed.success) {
    return galatValidasiZod(parsed.error, pathname);
  }

  try {
    const channelId = parsed.data.channelId ?? DEFAULT_CHANNEL_ID;
    await ensureActiveSigningKey(channelId);
    const keys = await listRegistryKeys(parsed.data.channelId);
    const workerPublicKey = getWorkerPublicInfo();

    return NextResponse.json(
      {
        data: {
          defaultChannelId: DEFAULT_CHANNEL_ID,
          workerPublicKey,
          keys,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("GET /api/v1/crypto/keys error:", error);
    return galatServer("Gagal memuat registri kunci kriptografi.", pathname);
  }
}
