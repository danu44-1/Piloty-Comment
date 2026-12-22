import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { tolakAsalLain } from "@/lib/api/origin";
import {
  galatJsonRusak,
  galatServer,
  galatTerlarang,
  galatTidakDitemukan,
  galatTidakTerautentikasi,
  galatValidasiZod,
} from "@/lib/api/problem-details";
import { catatPeristiwaKeamanan, ekstrakIpKlien } from "@/lib/security-log";
import { skemaRevokeKey } from "@/lib/scheme/api-crypto";
import { revokeChannelSigningKey } from "@/lib/crypto/service";

/**
 * POST /api/v1/crypto/keys/revoke
 * Mencabut kunci Ed25519 (status -> compromised + timestamp dugaan bocor revokedSince).
 * Khusus ADMIN (izin: crypto:kunci-kelola) + anti-CSRF Origin.
 */
export async function POST(request: Request) {
  const pathname = new URL(request.url).pathname;

  const ditolakAsal = tolakAsalLain(request, pathname);
  if (ditolakAsal) return ditolakAsal;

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
      alasan: "pencabutan-kunci-tanpa-izin",
      status: 403,
    });
    return galatTerlarang("Hanya ADMIN yang berhak mencabut kunci kanal.", pathname);
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return galatJsonRusak(pathname);
  }

  const parsed = skemaRevokeKey.safeParse(rawBody);
  if (!parsed.success) {
    return galatValidasiZod(parsed.error, pathname);
  }

  try {
    const revoked = await revokeChannelSigningKey(
      parsed.data.channelId,
      parsed.data.kid,
      parsed.data.revokedSince,
    );

    if (!revoked) {
      return galatTidakDitemukan(
        "Kunci kriptografi",
        `${parsed.data.channelId}:kid:${parsed.data.kid}`,
        pathname,
      );
    }

    catatPeristiwaKeamanan("crypto.key.revoked", {
      rute: pathname,
      ip: ekstrakIpKlien(request.headers),
      userId: p.id,
      peran: p.peran,
      targetId: `${revoked.channelId}:kid:${revoked.kid}`,
      alasan: `revokedSince=${revoked.revokedSince}`,
      status: 200,
    });

    return NextResponse.json({ data: revoked }, { status: 200 });
  } catch (error) {
    console.error("POST /api/v1/crypto/keys/revoke error:", error);
    return galatServer("Gagal mencabut kunci penandatanganan.", pathname);
  }
}
