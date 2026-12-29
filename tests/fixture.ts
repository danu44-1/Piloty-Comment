import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db/prisma";
import type { Peran, Pengguna } from "@/lib/otorisasi";
import type { KATEGORI_ATURAN } from "@/lib/scheme/api-rule";

export type KategoriAturan = (typeof KATEGORI_ATURAN)[number];

/**
 * Penjaga lapis dalam: menolak penghapusan/mutasi data uji bila DATABASE_URL
 * tidak mengarah ke basis data yang memuat '_uji' (tanpa mencetak URL).
 */
export function pastikanDbUji() {
  const rawUrl = process.env.DATABASE_URL?.trim() ?? "";
  let namaDb = "";
  try {
    namaDb = new URL(rawUrl).pathname.replace(/^\/+/, "");
  } catch {
    namaDb = "";
  }
  if (!namaDb.includes("_uji")) {
    throw new Error(
      "Penolakan keamanan fixture: DATABASE_URL tidak mengarah ke basis data '_uji'.",
    );
  }
}

export async function bersihkanDb() {
  pastikanDbUji();
  await prisma.signedRuleBundle.deleteMany();
  await prisma.cryptoKeyRecord.deleteMany();
  await prisma.moderationRule.deleteMany();
  await prisma.session.deleteMany();
  await prisma.account.deleteMany();
  await prisma.verification.deleteMany();
  await prisma.user.deleteMany();
}

export async function buatAkunUji(
  nama: string,
  peran: Peran = "MODERATOR",
): Promise<Pengguna & { email: string; name: string }> {
  pastikanDbUji();
  const sandi = process.env.SANDI_UJI?.trim() || "SandiUjiLokal123!";
  const passwordHash = await hashPassword(sandi);
  const userId = `uji-${nama}-${randomUUID().slice(0, 8)}`;
  const email = `${nama}@uji.local`;

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        id: userId,
        name: nama,
        email,
        emailVerified: true,
        role: peran,
      },
    });

    await tx.account.create({
      data: {
        id: `acc-${userId}`,
        accountId: userId,
        providerId: "credential",
        userId,
        password: passwordHash,
      },
    });

    return created;
  });

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    peran,
  };
}

export async function buatRuleUji(
  pemilikId: string | null,
  judul: string,
  opsi?: {
    id?: number;
    code?: string;
    kategori?: KategoriAturan;
    deskripsi?: string;
    enabled?: boolean;
  },
) {
  pastikanDbUji();
  const slugDasar = judul
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const code =
    opsi?.code ??
    `${slugDasar || "rule"}-${randomUUID().slice(0, 6)}`;

  return prisma.moderationRule.create({
    data: {
      ...(opsi?.id !== undefined ? { id: opsi.id } : {}),
      code,
      title: judul,
      description: opsi?.deskripsi ?? "Data sintetis untuk pengujian otomatis.",
      category: opsi?.kategori ?? "spam",
      enabled: opsi?.enabled ?? true,
      pemilikId,
    },
  });
}
