import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/db/prisma";

export type AturanModerasiPublik = {
  id: number;
  code: string;
  title: string;
  description: string;
  category: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

/**
 * Data bersama: konfigurasi aturan moderasi standar (non-PII, sama untuk semua
 * tampilan moderasi dan jarang berubah dibanding aliran komentar YouTube).
 * Di-cache dengan Cache Components dan dibatalkan via revalidateTag("rules", "max").
 */
export async function daftarAturanModerasi(): Promise<{
  rules: AturanModerasiPublik[];
  diambilPada: string;
}> {
  "use cache";
  cacheLife("hours");
  cacheTag("rules");

  const rows = await prisma.moderationRule.findMany({
    orderBy: { id: "asc" },
  });

  const rules: AturanModerasiPublik[] = rows.map((row) => ({
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    category: row.category,
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));

  // Waktu pengambilan ikut tersimpan di cache sehingga perilaku stale-while-revalidate dapat diamati
  return { rules, diambilPada: new Date().toISOString() };
}
