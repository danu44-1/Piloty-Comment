import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { hashPassword } from "better-auth/crypto";
import { Prisma } from "@/generated/prisma/client";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { prisma } from "@/lib/db/prisma";
import { skemaUserQuery, skemaPostUser } from "@/lib/scheme/api-user";
import { tolakAsalLain } from "@/lib/api/origin";
import { catatPeristiwaKeamanan, ekstrakIpKlien } from "@/lib/security-log";
import {
  galatJsonRusak,
  galatQueryRusak,
  galatValidasiZod,
  galatKonflik,
  galatServer,
  galatTidakTerautentikasi,
  galatTerlarang,
} from "@/lib/api/problem-details";

/**
 * GET /api/v1/users
 * Endpoint khusus ADMIN untuk melihat daftar pengguna (DTO minimal tanpa kolom rahasia).
 * Menunjukkan perbedaan 401 (tanpa sesi), 403 (bukan ADMIN), dan 200 (ADMIN).
 */
export async function GET(request: Request) {
  let pathname = "/api/v1/users";
  let searchParams: Record<string, string>;

  try {
    decodeURIComponent(request.url);
    const parsedUrl = new URL(request.url);
    pathname = parsedUrl.pathname;
    searchParams = Object.fromEntries(parsedUrl.searchParams.entries());
  } catch {
    return galatQueryRusak(pathname);
  }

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

  const hasilValidasi = skemaUserQuery.safeParse(searchParams);
  if (!hasilValidasi.success) {
    return galatValidasiZod(hasilValidasi.error, pathname);
  }

  const { page, limit, search, email } = hasilValidasi.data;
  const conditions: Prisma.UserWhereInput[] = [];

  if (email) {
    conditions.push({
      email: { contains: email.trim().toLowerCase(), mode: "insensitive" },
    });
  }

  if (search) {
    conditions.push({
      OR: [
        { email: { contains: search.trim().toLowerCase(), mode: "insensitive" } },
        { name: { contains: search.trim(), mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.UserWhereInput =
    conditions.length > 0 ? { AND: conditions } : {};

  const skip = (page - 1) * limit;

  try {
    const [total, users] = await prisma.$transaction([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;

    return NextResponse.json(
      {
        data: users,
        pagination: {
          page,
          limit,
          total,
          totalPages,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("GET /api/v1/users error:", error);
    return galatServer(
      "Gagal mengambil daftar pengguna dari basis data.",
      pathname,
    );
  }
}

/**
 * POST /api/v1/users
 * Endpoint khusus ADMIN untuk membuat akun pengguna baru (role selalu default MODERATOR).
 */
export async function POST(request: Request) {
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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return galatJsonRusak(pathname);
  }

  const hasilValidasi = skemaPostUser.safeParse(rawBody);
  if (!hasilValidasi.success) {
    return galatValidasiZod(hasilValidasi.error, pathname);
  }

  const emailNormal = hasilValidasi.data.email.trim().toLowerCase();
  const nama =
    hasilValidasi.data.name?.trim() || emailNormal.split("@")[0] || "Pengguna";
  const passwordHash = await hashPassword(hasilValidasi.data.kataSandi);
  const userId = randomUUID();

  try {
    const userBaru = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          id: userId,
          name: nama,
          email: emailNormal,
          emailVerified: false,
          role: "MODERATOR",
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      await tx.account.create({
        data: {
          id: randomUUID(),
          accountId: userId,
          providerId: "credential",
          userId,
          password: passwordHash,
        },
      });

      return user;
    });

    return NextResponse.json(userBaru, {
      status: 201,
      headers: {
        Location: `/api/v1/users/${userBaru.id}`,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return galatKonflik(
        "Alamat email sudah terdaftar pada sistem.",
        pathname,
      );
    }

    console.error("POST /api/v1/users error:", error);
    return galatServer("Gagal menyimpan data pengguna baru.", pathname);
  }
}
