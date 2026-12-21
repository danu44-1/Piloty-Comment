import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { cakupanRule, type Pengguna } from "@/lib/otorisasi";

export type AturanModerasiPublik = {
  id: number;
  code: string;
  title: string;
  description: string;
  category: string;
  enabled: boolean;
  pemilikId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MasukanBuatRule = {
  code: string;
  title: string;
  description: string;
  category: string;
  enabled: boolean;
};

export type MasukanUbahRule = Partial<MasukanBuatRule>;

function serialisasiRule(row: {
  id: number;
  code: string;
  title: string;
  description: string;
  category: string;
  enabled: boolean;
  pemilikId: string | null;
  createdAt: Date;
  updatedAt: Date;
}): AturanModerasiPublik {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    category: row.category,
    enabled: row.enabled,
    pemilikId: row.pemilikId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Data bersama: template aturan moderasi bawaan sistem (pemilikId = null, non-PII).
 * Di-cache dengan Cache Components dan dibatalkan via revalidateTag("rules", "max").
 * Data aturan milik pengguna tertentu TIDAK pernah masuk cache bersama ini.
 */
export async function daftarAturanModerasi(): Promise<{
  rules: AturanModerasiPublik[];
  diambilPada: string;
}> {
  "use cache";
  cacheLife("hours");
  cacheTag("rules");

  const rows = await prisma.moderationRule.findMany({
    where: { pemilikId: null },
    orderBy: { id: "asc" },
  });

  return {
    rules: rows.map(serialisasiRule),
    diambilPada: new Date().toISOString(),
  };
}

/**
 * Mengambil daftar aturan dalam cakupan pengguna (per-request, tanpa cache bersama).
 * ADMIN melihat seluruh aturan; MODERATOR hanya melihat aturan miliknya sendiri.
 */
export async function daftarRuleMilik(
  p: Pengguna,
  filter?: { category?: string; enabled?: boolean },
): Promise<AturanModerasiPublik[]> {
  const where: Prisma.ModerationRuleWhereInput = {
    ...cakupanRule(p),
    ...(filter?.category !== undefined ? { category: filter.category } : {}),
    ...(filter?.enabled !== undefined ? { enabled: filter.enabled } : {}),
  };

  const rows = await prisma.moderationRule.findMany({
    where,
    orderBy: { id: "desc" },
  });

  return rows.map(serialisasiRule);
}

/**
 * Mencari aturan moderasi aktif dalam cakupan pengguna dengan query builder terparameterisasi
 * (mitigasi OWASP A05 SQL Injection dan A01 IDOR).
 */
export async function cariRule(
  p: Pengguna,
  q: string,
): Promise<AturanModerasiPublik[]> {
  const rows = await prisma.moderationRule.findMany({
    where: {
      ...cakupanRule(p),
      enabled: true,
      title: { contains: q, mode: "insensitive" },
    },
    orderBy: { id: "desc" },
    take: 50,
  });

  return rows.map(serialisasiRule);
}

/**
 * Mengambil satu aturan dalam cakupan kepemilikan pengguna.
 * Mengembalikan null bila tidak ada atau milik pengguna lain (404 anti-IDOR).
 */
export async function ambilRuleMilik(p: Pengguna, id: number) {
  return prisma.moderationRule.findFirst({
    where: { id, ...cakupanRule(p) },
  });
}

/**
 * Membuat aturan baru dengan pemilikId yang SELALU berasal dari sesi server.
 */
export async function buatRuleMilik(p: Pengguna, data: MasukanBuatRule) {
  return prisma.moderationRule.create({
    data: {
      code: data.code,
      title: data.title,
      description: data.description,
      category: data.category,
      enabled: data.enabled,
      pemilikId: p.id,
    },
  });
}

/**
 * Memperbarui aturan dalam cakupan kepemilikan pengguna (klausa where memuat cakupanRule).
 * Mengembalikan null bila aturan tidak ada atau milik pengguna lain.
 */
export async function ubahRuleMilik(
  p: Pengguna,
  id: number,
  data: MasukanUbahRule,
) {
  const hasil = await prisma.moderationRule.updateMany({
    where: { id, ...cakupanRule(p) },
    data,
  });

  if (hasil.count === 0) return null;

  return prisma.moderationRule.findFirst({
    where: { id, ...cakupanRule(p) },
  });
}

/**
 * Menghapus aturan dalam cakupan kepemilikan pengguna.
 * Mengembalikan false bila tidak ada atau bukan milik p (anti-IDOR).
 */
export async function hapusRuleMilik(p: Pengguna, id: number): Promise<boolean> {
  const hasil = await prisma.moderationRule.deleteMany({
    where: { id, ...cakupanRule(p) },
  });
  return hasil.count > 0;
}
