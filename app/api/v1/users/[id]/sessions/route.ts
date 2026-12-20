import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { prisma } from "@/lib/db/prisma";
import { catatPeristiwaKeamanan, ekstrakIpKlien } from "@/lib/security-log";
import {
  bacaIdPenggunaDariParam,
  galatTidakDitemukan,
  galatServer,
  galatTidakTerautentikasi,
  galatTerlarang,
} from "@/lib/api/problem-details";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/v1/users/{id}/sessions
 * Khusus ADMIN: melihat daftar sesi aktif milik pengguna tertentu (DTO minimal tanpa token).
 */
export async function GET(request: Request, context: RouteContext) {
  const pathname = new URL(request.url).pathname;
  const ip = ekstrakIpKlien(request.headers);

  const p = await ambilSesi();
  if (!p) {
    catatPeristiwaKeamanan("access.unauthenticated", { rute: pathname, ip, status: 401 });
    return galatTidakTerautentikasi("Silakan masuk terlebih dahulu.", pathname);
  }
  if (!boleh(p, "pengguna:lihat")) {
    catatPeristiwaKeamanan("access.forbidden", { rute: pathname, ip, userId: p.id, peran: p.peran, status: 403 });
    return galatTerlarang("Peran Anda tidak memiliki izin ini.", pathname);
  }

  const { id: rawId } = await context.params;
  const validasiId = bacaIdPenggunaDariParam(rawId, pathname);
  if (validasiId.errorResponse) {
    return validasiId.errorResponse;
  }

  const { id } = validasiId;

  try {
    const userAda = await prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!userAda) {
      return galatTidakDitemukan("Pengguna", id, pathname);
    }

    const sessions = await prisma.session.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        createdAt: true,
        userAgent: true,
      },
    });

    return NextResponse.json({ data: sessions }, { status: 200 });
  } catch (error) {
    console.error(`GET /api/v1/users/${id}/sessions error:`, error);
    return galatServer(
      "Gagal mengambil daftar relasi sesi pengguna.",
      pathname,
    );
  }
}
