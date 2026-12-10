import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { skemaPostRule, skemaRuleQuery } from "@/lib/scheme/api-rule";
import {
  galatJsonRusak,
  galatKonflik,
  galatQueryRusak,
  galatServer,
  galatValidasiZod,
} from "@/lib/api/problem-details";

/**
 * GET /api/v1/rules
 * Mengambil daftar aturan moderasi dengan filter opsional category dan enabled.
 */
export async function GET(request: Request) {
  let pathname = "/api/v1/rules";
  let searchParams: Record<string, string>;

  try {
    decodeURIComponent(request.url);
    const parsedUrl = new URL(request.url);
    pathname = parsedUrl.pathname;
    searchParams = Object.fromEntries(parsedUrl.searchParams.entries());
  } catch {
    return galatQueryRusak(pathname);
  }

  const hasilValidasi = skemaRuleQuery.safeParse(searchParams);
  if (!hasilValidasi.success) {
    return galatValidasiZod(hasilValidasi.error, pathname);
  }

  const where: Prisma.ModerationRuleWhereInput = {};
  if (hasilValidasi.data.category !== undefined) {
    where.category = hasilValidasi.data.category;
  }
  if (hasilValidasi.data.enabled !== undefined) {
    where.enabled = hasilValidasi.data.enabled;
  }

  try {
    const rules = await prisma.moderationRule.findMany({
      where,
      orderBy: { id: "asc" },
    });

    return NextResponse.json({ data: rules }, { status: 200 });
  } catch (error) {
    console.error("GET /api/v1/rules error:", error);
    return galatServer(
      "Gagal mengambil daftar aturan moderasi dari basis data.",
      pathname,
    );
  }
}

/**
 * POST /api/v1/rules
 * Menambahkan aturan moderasi baru dan membatalkan cache tag "rules".
 */
export async function POST(request: Request) {
  const pathname = new URL(request.url).pathname;
  let rawBody: unknown;

  try {
    rawBody = await request.json();
  } catch {
    return galatJsonRusak(pathname);
  }

  const hasilValidasi = skemaPostRule.safeParse(rawBody);
  if (!hasilValidasi.success) {
    return galatValidasiZod(hasilValidasi.error, pathname);
  }

  try {
    const ruleBaru = await prisma.moderationRule.create({
      data: hasilValidasi.data,
    });

    revalidateTag("rules", "max");

    return NextResponse.json(ruleBaru, {
      status: 201,
      headers: {
        Location: `/api/v1/rules/${ruleBaru.id}`,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return galatKonflik(
        "Kode aturan moderasi sudah terdaftar pada sistem.",
        pathname,
      );
    }

    console.error("POST /api/v1/rules error:", error);
    return galatServer("Gagal menyimpan aturan moderasi baru.", pathname);
  }
}
