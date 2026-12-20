import { NextResponse } from "next/server";
import { hashPassword } from "better-auth/crypto";
import { Prisma } from "@/generated/prisma/client";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { prisma } from "@/lib/db/prisma";
import { skemaPatchUser } from "@/lib/scheme/api-user";
import { tolakAsalLain } from "@/lib/api/origin";
import { catatPeristiwaKeamanan, ekstrakIpKlien } from "@/lib/security-log";
import {
  bacaIdPenggunaDariParam,
  galatJsonRusak,
  galatValidasiZod,
  galatTidakDitemukan,
  galatKonflik,
  galatServer,
  galatTidakTerautentikasi,
  galatTerlarang,
} from "@/lib/api/problem-details";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/v1/users/{id}
 * Khusus ADMIN: mengambil detail satu pengguna (DTO minimal).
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
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      return galatTidakDitemukan("Pengguna", id, pathname);
    }

    return NextResponse.json(user, { status: 200 });
  } catch (error) {
    console.error(`GET /api/v1/users/${id} error:`, error);
    return galatServer("Gagal mengambil detail data pengguna.", pathname);
  }
}

/**
 * PATCH /api/v1/users/{id}
 * Khusus ADMIN: pembaruan parsial data pengguna.
 */
export async function PATCH(request: Request, context: RouteContext) {
  const pathname = new URL(request.url).pathname;

  const ditolakAsal = tolakAsalLain(request, pathname);
  if (ditolakAsal) return ditolakAsal;

  const ip = ekstrakIpKlien(request.headers);
  const p = await ambilSesi();
  if (!p) {
    catatPeristiwaKeamanan("access.unauthenticated", { rute: pathname, ip, status: 401 });
    return galatTidakTerautentikasi("Silakan masuk terlebih dahulu.", pathname);
  }
  if (!boleh(p, "pengguna:kelola")) {
    catatPeristiwaKeamanan("access.forbidden", { rute: pathname, ip, userId: p.id, peran: p.peran, status: 403 });
    return galatTerlarang("Peran Anda tidak memiliki izin ini.", pathname);
  }

  const { id: rawId } = await context.params;
  const validasiId = bacaIdPenggunaDariParam(rawId, pathname);
  if (validasiId.errorResponse) {
    return validasiId.errorResponse;
  }

  const { id } = validasiId;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return galatJsonRusak(pathname);
  }

  const hasilValidasi = skemaPatchUser.safeParse(rawBody);
  if (!hasilValidasi.success) {
    return galatValidasiZod(hasilValidasi.error, pathname);
  }

  const data: Prisma.UserUpdateInput = {};
  if (hasilValidasi.data.name !== undefined) {
    data.name = hasilValidasi.data.name.trim();
  }
  if (hasilValidasi.data.email !== undefined) {
    data.email = hasilValidasi.data.email.trim().toLowerCase();
  }

  try {
    const userTerupdate = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (hasilValidasi.data.kataSandi !== undefined) {
        const passwordHash = await hashPassword(hasilValidasi.data.kataSandi);
        await tx.account.updateMany({
          where: { userId: id, providerId: "credential" },
          data: { password: passwordHash },
        });
      }

      return updated;
    });

    return NextResponse.json(userTerupdate, { status: 200 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2025") {
        return galatTidakDitemukan("Pengguna", id, pathname);
      }
      if (error.code === "P2002") {
        return galatKonflik(
          "Alamat email sudah digunakan oleh akun lain.",
          pathname,
        );
      }
    }

    console.error(`PATCH /api/v1/users/${id} error:`, error);
    return galatServer("Gagal memperbarui data pengguna.", pathname);
  }
}

/**
 * DELETE /api/v1/users/{id}
 * Khusus ADMIN: menghapus pengguna (menolak penghapusan akun ADMIN sendiri).
 */
export async function DELETE(request: Request, context: RouteContext) {
  const pathname = new URL(request.url).pathname;

  const ditolakAsal = tolakAsalLain(request, pathname);
  if (ditolakAsal) return ditolakAsal;

  const ip = ekstrakIpKlien(request.headers);
  const p = await ambilSesi();
  if (!p) {
    catatPeristiwaKeamanan("access.unauthenticated", { rute: pathname, ip, status: 401 });
    return galatTidakTerautentikasi("Silakan masuk terlebih dahulu.", pathname);
  }
  if (!boleh(p, "pengguna:kelola")) {
    catatPeristiwaKeamanan("access.forbidden", { rute: pathname, ip, userId: p.id, peran: p.peran, status: 403 });
    return galatTerlarang("Peran Anda tidak memiliki izin ini.", pathname);
  }

  const { id: rawId } = await context.params;
  const validasiId = bacaIdPenggunaDariParam(rawId, pathname);
  if (validasiId.errorResponse) {
    return validasiId.errorResponse;
  }

  const { id } = validasiId;

  if (id === p.id) {
    return galatKonflik(
      "Admin tidak dapat menghapus akunnya sendiri melalui endpoint ini.",
      pathname,
    );
  }

  try {
    await prisma.user.delete({
      where: { id },
    });

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return galatTidakDitemukan("Pengguna", id, pathname);
    }

    console.error(`DELETE /api/v1/users/${id} error:`, error);
    return galatServer("Gagal menghapus data pengguna.", pathname);
  }
}
