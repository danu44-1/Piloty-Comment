import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { daftarRuleMilik } from "@/lib/layanan/rules";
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
import { skemaExportBundle } from "@/lib/scheme/api-crypto";
import { CryptoValidationError } from "@/lib/crypto/canonical";
import { exportSignedRuleBundleFromDb } from "@/lib/crypto/service";

/**
 * POST /api/v1/crypto/bundles/export
 * Alur Utama Bagian A (Sisi Pengirim):
 * Mengambil ModerationRule nyata dalam cakupan kepemilikan pengguna (daftarRuleMilik),
 * menandatangani secara berantai (Ed25519), lalu membungkusnya dengan enkripsi hibrida
 * (X25519 ephemeral + HKDF-SHA256 + AES-256-GCM + AAD) ke kunci publik penerima.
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
  if (!boleh(p, "crypto:bundle-ekspor")) {
    catatPeristiwaKeamanan("access.forbidden", {
      rute: pathname,
      ip: ekstrakIpKlien(request.headers),
      userId: p.id,
      peran: p.peran,
      status: 403,
    });
    return galatTerlarang("Peran Anda tidak memiliki izin mengekspor paket moderasi.", pathname);
  }

  let rawBody: unknown = {};
  const text = await request.text();
  if (text.trim().length > 0) {
    try {
      rawBody = JSON.parse(text);
    } catch {
      return galatJsonRusak(pathname);
    }
  }

  const parsed = skemaExportBundle.safeParse(rawBody);
  if (!parsed.success) {
    return galatValidasiZod(parsed.error, pathname);
  }

  try {
    const rules = await daftarRuleMilik(p);
    if (rules.length === 0) {
      return responProblemDetails({
        type: "https://api.piloty.test/errors/empty-rules",
        title: "Unprocessable Content",
        status: 422,
        detail: "Tidak ada aturan moderasi dalam cakupan akun Anda untuk diekspor.",
        instance: pathname,
      });
    }

    const exported = await exportSignedRuleBundleFromDb({
      channelId: parsed.data.channelId,
      actorId: p.id,
      rules: rules.map((r) => ({
        code: r.code,
        title: r.title,
        description: r.description,
        category: r.category,
        enabled: r.enabled,
      })),
      recipientX25519PubHex: parsed.data.recipientX25519PubHex,
    });

    catatPeristiwaKeamanan("crypto.bundle.exported", {
      rute: pathname,
      ip: ekstrakIpKlien(request.headers),
      userId: p.id,
      peran: p.peran,
      targetId: `${exported.channelId}:kid:${exported.kid}`,
      status: 201,
    });

    return NextResponse.json({ data: exported }, { status: 201 });
  } catch (error) {
    if (error instanceof CryptoValidationError) {
      return responProblemDetails({
        type: "https://api.piloty.test/errors/crypto-validation",
        title: "Unprocessable Content",
        status: 422,
        detail: error.message,
        instance: pathname,
      });
    }
    console.error("POST /api/v1/crypto/bundles/export error:", error);
    return galatServer("Gagal membuat paket aturan moderasi bertanda tangan.", pathname);
  }
}
