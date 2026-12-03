import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  bacaIdDariParam,
  galatTidakDitemukan,
  galatServer,
} from "@/lib/api/problem-details";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * Operasi 6: GET Relasi Sesi Pengguna
 * Path: GET /api/v1/users/{id}/sessions
 * Mengembalikan daftar seluruh sesi aktif yang dimiliki pengguna tertentu.
 */
export async function GET(request: NextRequest, context: RouteContext) {
  const { id: rawId } = await context.params;
  const validasiId = bacaIdDariParam(rawId, request.nextUrl.pathname);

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
      return galatTidakDitemukan("Pengguna", id, request.nextUrl.pathname);
    }

    const sessions = await prisma.session.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        uuid: true,
        userId: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ data: sessions }, { status: 200 });
  } catch (error) {
    console.error(`GET /api/v1/users/${id}/sessions error:`, error);
    return galatServer(
      "Gagal mengambil daftar relasi sesi pengguna.",
      request.nextUrl.pathname
    );
  }
}
