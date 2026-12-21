import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import {
  ambilRuleMilik,
  hapusRuleMilik,
  ubahRuleMilik,
} from "@/lib/layanan/rules";
import { skemaPatchRule } from "@/lib/scheme/api-rule";
import { tolakAsalLain } from "@/lib/api/origin";
import { catatPeristiwaKeamanan } from "@/lib/security-log";
import {
  bacaIdDariParam,
  galatJsonRusak,
  galatKonflik,
  galatServer,
  galatTerlarang,
  galatTidakDitemukan,
  galatTidakTerautentikasi,
  galatValidasiZod,
} from "@/lib/api/problem-details";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/v1/rules/{id}
 * Mengambil detail satu aturan moderasi dalam cakupan kepemilikan pengguna.
 * Mengembalikan 404 baik bila tidak ada maupun milik pengguna lain (anti-IDOR).
 */
export async function GET(request: Request, context: RouteContext) {
  const pathname = new URL(request.url).pathname;

  const p = await ambilSesi();
  if (!p) {
    return galatTidakTerautentikasi("Silakan masuk terlebih dahulu.", pathname);
  }
  if (!boleh(p, "rule:lihat")) {
    return galatTerlarang("Peran Anda tidak memiliki izin ini.", pathname);
  }

  const { id: rawId } = await context.params;
  const validasiId = bacaIdDariParam(rawId, pathname);
  if (validasiId.errorResponse) {
    return validasiId.errorResponse;
  }

  const { id } = validasiId;

  try {
    const rule = await ambilRuleMilik(p, id);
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
 * Memperbarui sebagian atribut aturan moderasi dalam cakupan kepemilikan pengguna.
 */
export async function PATCH(request: Request, context: RouteContext) {
  const pathname = new URL(request.url).pathname;

  const ditolakAsal = tolakAsalLain(request, pathname);
  if (ditolakAsal) return ditolakAsal;

  const p = await ambilSesi();
  if (!p) {
    catatPeristiwaKeamanan("access.unauthenticated", { rute: pathname, status: 401 });
    return galatTidakTerautentikasi("Silakan masuk terlebih dahulu.", pathname);
  }
  if (!boleh(p, "rule:ubah")) {
    catatPeristiwaKeamanan("access.forbidden", { rute: pathname, userId: p.id, peran: p.peran, status: 403 });
    return galatTerlarang("Peran Anda tidak memiliki izin ini.", pathname);
  }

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
    const ruleTerupdate = await ubahRuleMilik(p, id, hasilValidasi.data);
    if (!ruleTerupdate) {
      catatPeristiwaKeamanan("access.denied", {
        rute: `PATCH /api/v1/rules/[id]`,
        userId: p.id,
        peran: p.peran,
        targetId: String(id),
        alasan: "objek-tidak-ditemukan-atau-bukan-milik",
        status: 404,
      });
      return galatTidakDitemukan("Aturan moderasi", id, pathname);
    }

    revalidateTag("rules", "max");

    return NextResponse.json(ruleTerupdate, { status: 200 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return galatKonflik(
        "Kode aturan moderasi sudah digunakan oleh aturan lain.",
        pathname,
      );
    }

    console.error(`PATCH /api/v1/rules/${id} error:`, error);
    return galatServer("Gagal memperbarui aturan moderasi.", pathname);
  }
}

/**
 * DELETE /api/v1/rules/{id}
 * Menghapus aturan moderasi dalam cakupan kepemilikan pengguna.
 * Tidak ada atau milik pengguna lain: jawaban sama (404) agar ID tidak terkonfirmasi.
 */
export async function DELETE(request: Request, context: RouteContext) {
  const pathname = new URL(request.url).pathname;

  const ditolakAsal = tolakAsalLain(request, pathname);
  if (ditolakAsal) return ditolakAsal;

  const p = await ambilSesi();
  if (!p) {
    catatPeristiwaKeamanan("access.unauthenticated", { rute: pathname, status: 401 });
    return galatTidakTerautentikasi("Silakan masuk terlebih dahulu.", pathname);
  }
  if (!boleh(p, "rule:hapus")) {
    catatPeristiwaKeamanan("access.forbidden", { rute: pathname, userId: p.id, peran: p.peran, status: 403 });
    return galatTerlarang("Peran Anda tidak memiliki izin ini.", pathname);
  }

  const { id: rawId } = await context.params;
  const validasiId = bacaIdDariParam(rawId, pathname);
  if (validasiId.errorResponse) {
    return validasiId.errorResponse;
  }

  const { id } = validasiId;

  try {
    const terhapus = await hapusRuleMilik(p, id);
    if (!terhapus) {
      catatPeristiwaKeamanan("access.denied", {
        rute: `DELETE /api/v1/rules/[id]`,
        userId: p.id,
        peran: p.peran,
        targetId: String(id),
        alasan: "objek-tidak-ditemukan-atau-bukan-milik",
        status: 404,
      });
      return galatTidakDitemukan("Aturan moderasi", id, pathname);
    }

    revalidateTag("rules", "max");

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error(`DELETE /api/v1/rules/${id} error:`, error);
    return galatServer("Gagal menghapus aturan moderasi.", pathname);
  }
}
