import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { skemaPatchRule } from "@/lib/scheme/api-rule";
import {
  bacaIdDariParam,
  galatJsonRusak,
  galatKonflik,
  galatServer,
  galatTidakDitemukan,
  galatValidasiZod,
} from "@/lib/api/problem-details";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/v1/rules/{id}
 * Mengambil detail satu aturan moderasi berdasarkan ID bilangan bulat positif.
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
    const rule = await prisma.moderationRule.findUnique({
      where: { id },
    });

    if (!rule) {
      return galatTidakDitemukan("Aturan moderasi", id, pathname);
    }

    return NextResponse.json(rule, { status: 200 });
  } catch (error) {
    console.error(`GET /api/v1/rules/${id} error:`, error);
    return galatServer("Gagal mengambil detail aturan moderasi.", pathname);
  }
}

/**
 * PATCH /api/v1/rules/{id}
 * Memperbarui sebagian atribut aturan moderasi dan membatalkan cache tag "rules".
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

  const hasilValidasi = skemaPatchRule.safeParse(rawBody);
  if (!hasilValidasi.success) {
    return galatValidasiZod(hasilValidasi.error, pathname);
  }

  try {
    const ruleTerupdate = await prisma.moderationRule.update({
      where: { id },
      data: hasilValidasi.data,
    });

    revalidateTag("rules", "max");

    return NextResponse.json(ruleTerupdate, { status: 200 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2025") {
        return galatTidakDitemukan("Aturan moderasi", id, pathname);
      }
      if (error.code === "P2002") {
        return galatKonflik(
          "Kode aturan moderasi sudah digunakan oleh aturan lain.",
          pathname,
        );
      }
    }

    console.error(`PATCH /api/v1/rules/${id} error:`, error);
    return galatServer("Gagal memperbarui aturan moderasi.", pathname);
  }
}

/**
 * DELETE /api/v1/rules/{id}
 * Menghapus aturan moderasi dan membatalkan cache tag "rules".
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
    await prisma.moderationRule.delete({
      where: { id },
    });

    revalidateTag("rules", "max");

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return galatTidakDitemukan("Aturan moderasi", id, pathname);
    }

    console.error(`DELETE /api/v1/rules/${id} error:`, error);
    return galatServer("Gagal menghapus aturan moderasi.", pathname);
  }
}
