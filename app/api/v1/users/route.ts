import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { buatSalt, hashKataSandi } from "@/lib/utils/password";
import { skemaUserQuery, skemaPostUser } from "@/lib/scheme/api-user";
import {
  galatJsonRusak,
  galatQueryRusak,
  galatValidasiZod,
  galatKonflik,
  galatServer,
} from "@/lib/api/problem-details";

/**
 * Operasi 1: GET Koleksi Pengguna
 * Path: GET /api/v1/users
 * Mendukung query params: page, limit (maks 50), search, email.
 * Menggunakan $transaction untuk menjamin konsistensi pembacaan data dan penghitungan total.
 */
export async function GET(request: Request) {
  let pathname = "/api/v1/users";
  let searchParams: Record<string, string>;

  try {
    decodeURIComponent(request.url);
    const parsedUrl = new URL(request.url);
    pathname = parsedUrl.pathname;
    searchParams = Object.fromEntries(parsedUrl.searchParams.entries());
  } catch (error) {
    if (
      error instanceof URIError ||
      (error instanceof Error && error.message.includes("malformed"))
    ) {
      return galatQueryRusak(pathname);
    }
    return galatQueryRusak(pathname);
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
      email: { contains: search.trim().toLowerCase(), mode: "insensitive" },
    });
  }

  const where: Prisma.UserWhereInput =
    conditions.length > 0 ? { AND: conditions } : {};

  const skip = (page - 1) * limit;

  try {
    // Pengambilan data dan kalkulasi meta total melalui transaksi baca
    const [total, users] = await prisma.$transaction([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { id: "asc" },
        select: {
          id: true,
          uuid: true,
          email: true,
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
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/v1/users error:", error);
    return galatServer(
      "Gagal mengambil daftar pengguna dari basis data.",
      pathname
    );
  }
}

/**
 * Operasi 2: POST Entitas Pengguna Baru
 * Path: POST /api/v1/users
 * Menerima body JSON: { email, kataSandi }
 */
export async function POST(request: Request) {
  const pathname = new URL(request.url).pathname;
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
  const salt = buatSalt();
  const passwordHash = hashKataSandi(hasilValidasi.data.kataSandi, salt);

  try {
    const userBaru = await prisma.user.create({
      data: {
        email: emailNormal,
        salt,
        passwordHash,
      },
      select: {
        id: true,
        uuid: true,
        email: true,
        createdAt: true,
        updatedAt: true,
      },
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
        pathname
      );
    }

    console.error("POST /api/v1/users error:", error);
    return galatServer(
      "Gagal menyimpan data pengguna baru.",
      pathname
    );
  }
}
