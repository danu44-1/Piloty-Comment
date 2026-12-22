import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { tolakAsalLain } from "@/lib/api/origin";
import {
  galatJsonRusak,
  galatServer,
  galatTerlarang,
  galatTidakTerautentikasi,
  galatValidasiZod,
  responProblemDetails,
} from "@/lib/api/problem-details";
import { catatPeristiwaKeamanan, ekstrakIpKlien } from "@/lib/security-log";
import { skemaVerifyBundle } from "@/lib/scheme/api-crypto";
import {
  BundleRejectedError,
  CryptoValidationError,
} from "@/lib/crypto/canonical";
import { verifyAndArchiveRuleBundleInDb } from "@/lib/crypto/service";

/**
 * POST /api/v1/crypto/bundles/verify
 * Alur Utama Bagian A & B (Sisi Penerima / Verifier):
 * Membuka enkripsi hibrida, memeriksa sambungan rantai (anti-replay), memeriksa status kunci aktif,
 * memverifikasi tanda tangan Ed25519, dan menyimpan arsip berstempel jam server.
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
  if (!boleh(p, "crypto:bundle-verifikasi")) {
    catatPeristiwaKeamanan("access.forbidden", {
      rute: pathname,
      ip: ekstrakIpKlien(request.headers),
      userId: p.id,
      peran: p.peran,
      status: 403,
    });
    return galatTerlarang("Peran Anda tidak memiliki izin memverifikasi paket.", pathname);
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return galatJsonRusak(pathname);
  }

  const parsed = skemaVerifyBundle.safeParse(rawBody);
  if (!parsed.success) {
    return galatValidasiZod(parsed.error, pathname);
  }

  try {
    const result = await verifyAndArchiveRuleBundleInDb({
      channelId: parsed.data.channelId,
      expectedKid: parsed.data.expectedKid,
      packetBase64: parsed.data.packetBase64,
      archive: parsed.data.archive,
    });

    catatPeristiwaKeamanan("crypto.bundle.verified", {
      rute: pathname,
      ip: ekstrakIpKlien(request.headers),
      userId: p.id,
      peran: p.peran,
      targetId: `${result.bundle.channelId}:kid:${result.bundle.kid}`,
      status: 200,
    });

    return NextResponse.json(
      {
        data: {
          status: result.status,
          archivedId: result.archivedId,
          channelId: result.bundle.channelId,
          kid: result.bundle.kid,
          ruleCount: result.bundle.ruleCount,
          receivedAt: result.bundle.receivedAt,
          prevSig: result.bundle.prevSig,
          signature: result.bundle.signature,
          rules: result.payload.rules,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof BundleRejectedError || error instanceof CryptoValidationError) {
      catatPeristiwaKeamanan("crypto.bundle.rejected", {
        rute: pathname,
        ip: ekstrakIpKlien(request.headers),
        userId: p.id,
        peran: p.peran,
        targetId: `${parsed.data.channelId}:kid:${parsed.data.expectedKid}`,
        alasan: error.message,
        status: 422,
      });
      return responProblemDetails({
        type: "https://api.piloty.test/errors/bundle-rejected",
        title: "Unprocessable Content",
        status: 422,
        detail: error.message,
        instance: pathname,
      });
    }
    console.error("POST /api/v1/crypto/bundles/verify error:", error);
    return galatServer("Gagal memverifikasi paket aturan moderasi.", pathname);
  }
}
