import { prisma } from "@/lib/db/prisma";
import type { Pengguna } from "@/lib/otorisasi";

export const A: Pengguna = {
  id: "uji-a",
  name: "Moderator A",
  email: "uji-a@contoh.test",
  peran: "MODERATOR",
};

export const B: Pengguna = {
  id: "uji-b",
  name: "Moderator B",
  email: "uji-b@contoh.test",
  peran: "MODERATOR",
};

export const ADMIN: Pengguna = {
  id: "uji-admin",
  name: "Admin Uji",
  email: "uji-admin@contoh.test",
  peran: "ADMIN",
};

const akun = (p: Pengguna) => ({
  id: p.id,
  name: p.name ?? p.id,
  email: p.email ?? `${p.id}@contoh.test`,
  emailVerified: false,
  role: p.peran,
  createdAt: new Date(),
  updatedAt: new Date(),
});

/**
 * Menyiapkan data uji sintetis pada basis data uji (piloty_test):
 * dua MODERATOR (A, B), satu ADMIN, dan satu ModerationRule milik A.
 */
export async function buatDataUji() {
  await prisma.moderationRule.deleteMany();
  await prisma.session.deleteMany();
  await prisma.account.deleteMany();
  await prisma.user.deleteMany({
    where: { email: { endsWith: "@contoh.test" } },
  });

  await prisma.user.createMany({ data: [A, B, ADMIN].map(akun) });

  return prisma.moderationRule.create({
    data: {
      code: "spam-uji-a",
      title: "Blokir Spam Milik A",
      description: "Data uji sintetis untuk verifikasi kepemilikan dan anti-IDOR.",
      category: "spam",
      enabled: true,
      pemilikId: A.id,
    },
  });
}
