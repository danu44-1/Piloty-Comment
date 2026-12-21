import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { buatRuleMilik, cariRule, daftarRuleMilik } from "@/lib/layanan/rules";
import { skemaPostRule, skemaRuleQuery } from "@/lib/scheme/api-rule";
import { tolakAsalLain } from "@/lib/api/origin";
import { catatPeristiwaKeamanan } from "@/lib/security-log";
import {
  galatJsonRusak,
  galatKonflik,
  galatQueryRusak,
  galatServer,
  galatTerlarang,
  galatTidakTerautentikasi,
  galatValidasiZod,
} from "@/lib/api/problem-details";

/**
 * GET /api/v1/rules
 * Mengambil daftar aturan moderasi dalam cakupan pengguna (MODERATOR: milik sendiri, ADMIN: semua).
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

  const p = await ambilSesi();
  if (!p) {
    catatPeristiwaKeamanan("access.unauthenticated", { rute: pathname, status: 401 });
    return galatTidakTerautentikasi("Silakan masuk terlebih dahulu.", pathname);
  }
  if (!boleh(p, "rule:lihat")) {
    catatPeristiwaKeamanan("access.forbidden", { rute: pathname, userId: p.id, peran: p.peran, status: 403 });
    return galatTerlarang("Peran Anda tidak memiliki izin ini.", pathname);
  }

  const hasilValidasi = skemaRuleQuery.safeParse(searchParams);
  if (!hasilValidasi.success) {
    return galatValidasiZod(hasilValidasi.error, pathname);
  }

  try {
    const q = hasilValidasi.data.q;
    const rules = q
      ? await cariRule(p, q)
      : await daftarRuleMilik(p, {
          category: hasilValidasi.data.category,
          enabled: hasilValidasi.data.enabled,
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
 * Menambahkan aturan moderasi baru dengan pemilikId yang selalu berasal dari sesi server.
 */
export async function POST(request: Request) {
  const pathname = new URL(request.url).pathname;

  const ditolakAsal = tolakAsalLain(request, pathname);
  if (ditolakAsal) return ditolakAsal;

  const p = await ambilSesi();
  if (!p) {
    catatPeristiwaKeamanan("access.unauthenticated", { rute: pathname, status: 401 });
    return galatTidakTerautentikasi("Silakan masuk terlebih dahulu.", pathname);
  }
  if (!boleh(p, "rule:buat")) {
    catatPeristiwaKeamanan("access.forbidden", { rute: pathname, userId: p.id, peran: p.peran, status: 403 });
    return galatTerlarang("Peran Anda tidak memiliki izin ini.", pathname);
  }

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
    const ruleBaru = await buatRuleMilik(p, hasilValidasi.data);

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
