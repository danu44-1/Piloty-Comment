import "server-only";

import { verifyPassword } from "better-auth/crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";

export type AkunPublik = {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: Date;
  updatedAt: Date;
};

function normalisasiEmail(email: string) {
  return email.trim().toLowerCase();
}

/** Verifikasi kata sandi terhadap akun credential Better Auth (scrypt). */
export async function verifikasiKataSandiId(
  userId: string,
  kataSandi: string,
): Promise<boolean> {
  const credentialAccount = await prisma.account.findFirst({
    where: { userId, providerId: "credential" },
    select: { password: true },
  });

  if (!credentialAccount?.password) {
    return false;
  }

  return verifyPassword({
    hash: credentialAccount.password,
    password: kataSandi,
  });
}

/** Membaca data publik akun berdasarkan ID Better Auth (DTO minimal). */
export async function ambilAkun(id: string): Promise<AkunPublik | null> {
  const akun = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!akun) return null;
  return {
    ...akun,
    role: akun.role === "ADMIN" ? "ADMIN" : "MODERATOR",
  };
}

/** Memperbarui email akun tanpa mengembalikan kolom sensitif. */
export async function ubahEmailAkun(id: string, emailBaru: string) {
  try {
    const akun = await prisma.user.update({
      where: { id },
      data: { email: normalisasiEmail(emailBaru) },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return {
      ...akun,
      role: akun.role === "ADMIN" ? "ADMIN" : "MODERATOR",
    };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return null;
    }

    throw error;
  }
}

/** Menghapus akun beserta seluruh sesi, akun kredensial, dan aturan secara atomik. */
export async function hapusAkun(id: string) {
  return prisma.$transaction(async (tx) => {
    await tx.session.deleteMany({ where: { userId: id } });
    await tx.account.deleteMany({ where: { userId: id } });
    await tx.moderationRule.deleteMany({ where: { pemilikId: id } });
    const hasil = await tx.user.deleteMany({ where: { id } });
    return hasil.count > 0;
  });
}
