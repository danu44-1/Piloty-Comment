import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { buatSalt, hashKataSandi } from "@/lib/utils/password";
import { skemaPatchUser } from "@/lib/scheme/api-user";
import {
  bacaIdDariParam,
  galatJsonRusak,
  galatValidasiZod,
  galatTidakDitemukan,
  galatKonflik,
  galatServer,
} from "@/lib/api/problem-details";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * Operasi 3: GET Detail Pengguna Tunggal
 * Path: GET /api/v1/users/{id}
 * Menggunakan params Promise dan await; validasi ID berupa bilangan bulat positif.
 */
export async function GET(request: Request, context: RouteContext) {
  const pathname = new URL(request.url).pathname;
  const { id: rawId } = await context.params;
  const validasiId = bacaIdDariParam(rawId, pathname);

  if (validasiId.errorResponse) {
    return validasiId.errorResponse;
  }

  const { id } = validasiId;

  try {
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        uuid: true,
        email: true,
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
    return galatServer(
      "Gagal mengambil detail data pengguna.",
      pathname
    );
  }
}

/**
 * Operasi 4: PATCH Pembaruan Parsial Pengguna
 * Path: PATCH /api/v1/users/{id}
 * Pembaruan parsial: menolak body kosong {} (minimal satu field).
 * Menangani Prisma P2025 sebagai 404 Not Found dan P2002 sebagai 409 Conflict.
 */
export async function PATCH(request: Request, context: RouteContext) {
  const pathname = new URL(request.url).pathname;
  const { id: rawId } = await context.params;
  const validasiId = bacaIdDariParam(rawId, pathname);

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

  if (hasilValidasi.data.email !== undefined) {
    data.email = hasilValidasi.data.email.trim().toLowerCase();
  }

  if (hasilValidasi.data.kataSandi !== undefined) {
    const salt = buatSalt();
    data.salt = salt;
    data.passwordHash = hashKataSandi(hasilValidasi.data.kataSandi, salt);
  }

  try {
    const userTerupdate = await prisma.user.update({
      where: { id },
      data,
      select: {
        id: true,
        uuid: true,
        email: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json(userTerupdate, { status: 200 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      // P2025: Record yang akan di-update tidak ditemukan
      if (error.code === "P2025") {
        return galatTidakDitemukan("Pengguna", id, pathname);
      }
      // P2002: Pelanggaran constraint unique email
      if (error.code === "P2002") {
        return galatKonflik(
          "Alamat email sudah digunakan oleh akun lain.",
          pathname
        );
      }
    }

    console.error(`PATCH /api/v1/users/${id} error:`, error);
    return galatServer(
      "Gagal memperbarui data pengguna.",
      pathname
    );
  }
}

/**
 * Operasi 5: DELETE Entitas Pengguna
 * Path: DELETE /api/v1/users/{id}
 * Memeriksa aturan onDelete: Restrict.
 * Jika pengguna memiliki sesi aktif -> konflik FK (P2003) menghasilkan 409 Conflict.
 * Jika pengguna tidak ada -> P2025 menghasilkan 404 Not Found.
 * Jika sukses (tanpa sesi) -> 204 No Content tanpa bodi.
 */
export async function DELETE(request: Request, context: RouteContext) {
  const pathname = new URL(request.url).pathname;
  const { id: rawId } = await context.params;
  const validasiId = bacaIdDariParam(rawId, pathname);

  if (validasiId.errorResponse) {
    return validasiId.errorResponse;
  }

  const { id } = validasiId;

  try {
    await prisma.user.delete({
      where: { id },
    });

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      // P2025: Record pengguna tidak ditemukan di database
      if (error.code === "P2025") {
        return galatTidakDitemukan("Pengguna", id, pathname);
      }
      // P2003: Pelanggaran constraint foreign key (onDelete: Restrict karena sesi aktif masih ada)
      if (error.code === "P2003") {
        return galatKonflik(
          "Pengguna tidak dapat dihapus karena masih memiliki relasi data sesi aktif (aturan relasi onDelete: Restrict).",
          pathname
        );
      }
    }

    console.error(`DELETE /api/v1/users/${id} error:`, error);
    return galatServer(
      "Gagal menghapus data pengguna.",
      pathname
    );
  }
}
