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
} from "@/lib/api/problem-details";
import { catatPeristiwaKeamanan, ekstrakIpKlien } from "@/lib/security-log";
import { skemaRotateKey } from "@/lib/scheme/api-crypto";
import { rotateChannelSigningKey } from "@/lib/crypto/service";

/**
 * POST /api/v1/crypto/keys/rotate
 * Merotasi kunci Ed25519 kanal: active -> deactivated (tetap untuk audit lama), kid baru -> active.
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
      alasan: "rotasi-kunci-tanpa-izin",
      status: 403,
    });
    return galatTerlarang("Hanya ADMIN yang berhak merotasi kunci kanal.", pathname);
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

  const parsed = skemaRotateKey.safeParse(rawBody);
  if (!parsed.success) {
    return galatValidasiZod(parsed.error, pathname);
  }

  try {
    const newKey = await rotateChannelSigningKey(parsed.data.channelId);

    catatPeristiwaKeamanan("crypto.key.rotated", {
      rute: pathname,
      ip: ekstrakIpKlien(request.headers),
      userId: p.id,
      peran: p.peran,
      targetId: `${newKey.channelId}:kid:${newKey.kid}`,
      status: 201,
    });

    return NextResponse.json({ data: newKey }, { status: 201 });
  } catch (error) {
    console.error("POST /api/v1/crypto/keys/rotate error:", error);
    return galatServer("Gagal melakukan rotasi kunci penandatanganan.", pathname);
  }
}
