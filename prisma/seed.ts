import "dotenv/config";
import { hashPassword } from "better-auth/crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL wajib diisi untuk menjalankan seed Prisma.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

async function main() {
  // 1. Seeding akun sintetis per peran (ADMIN & 2 MODERATOR) untuk uji RBAC & IDOR secara idempoten.
  // Kata sandi diambil dari environment variable SEED_PASSWORD / DEMO_KATA_SANDI (tidak pernah data nyata).
  const sandiSeed =
    process.env.SEED_PASSWORD?.trim() ||
    process.env.DEMO_KATA_SANDI?.trim() ||
    "DemoPassword123!";
  const passwordHash = await hashPassword(sandiSeed);

  const akunSintetis = [
    {
      id: "seed-admin",
      name: "Admin Piloty",
      email: "admin@piloty.test",
      role: "ADMIN",
    },
    {
      id: "seed-mod-a",
      name: "Moderator A",
      email: "moderator-a@piloty.test",
      role: "MODERATOR",
    },
    {
      id: "seed-mod-b",
      name: "Moderator B",
      email: "moderator-b@piloty.test",
      role: "MODERATOR",
    },
  ] as const;

  for (const akun of akunSintetis) {
    const user = await prisma.user.upsert({
      where: { email: akun.email },
      update: { name: akun.name, role: akun.role },
      create: {
        id: akun.id,
        name: akun.name,
        email: akun.email,
        emailVerified: true,
        role: akun.role,
      },
    });

    const existingAccount = await prisma.account.findFirst({
      where: { userId: user.id, providerId: "credential" },
      select: { id: true },
    });

    if (existingAccount) {
      await prisma.account.update({
        where: { id: existingAccount.id },
        data: { password: passwordHash },
      });
    } else {
      await prisma.account.create({
        data: {
          id: `acc-${user.id}`,
          accountId: user.id,
          providerId: "credential",
          userId: user.id,
          password: passwordHash,
        },
      });
    }
  }

  // 2. Seeding aturan moderasi bawaan sistem (pemilikId = null, hanya dapat dikelola ADMIN).
  const aturanBawaan = [
    {
      code: "spam",
      title: "Spam detection",
      description: "Detect repetitive comments and promotional spam.",
      category: "spam",
      enabled: true,
      pemilikId: null as string | null,
    },
    {
      code: "links",
      title: "Suspicious links",
      description: "Flag comments containing suspicious URLs.",
      category: "links",
      enabled: true,
      pemilikId: null as string | null,
    },
    {
      code: "words",
      title: "Blocked keywords",
      description: "Block comments containing restricted words.",
      category: "keywords",
      enabled: true,
      pemilikId: null as string | null,
    },
    {
      code: "review",
      title: "Manual review",
      description: "Send uncertain comments for manual moderation.",
      category: "review",
      enabled: true,
      pemilikId: null as string | null,
    },
  ];

  const modA = await prisma.user.findUniqueOrThrow({
    where: { email: "moderator-a@piloty.test" },
    select: { id: true },
  });
  const modB = await prisma.user.findUniqueOrThrow({
    where: { email: "moderator-b@piloty.test" },
    select: { id: true },
  });

  // 3. Seeding aturan berkepemilikan untuk masing-masing MODERATOR (mendukung verifikasi anti-IDOR).
  const aturanMilikModerator = [
    {
      code: "anti-scam-mod-a",
      title: "Filter Promosi Scam (Mod A)",
      description: "Menyaring komentar penipuan undian palsu milik Moderator A.",
      category: "spam",
      enabled: true,
      pemilikId: modA.id,
    },
    {
      code: "anti-phishing-mod-b",
      title: "Blokir Tautan Phishing (Mod B)",
      description: "Menyaring tautan pemendek URL berbahaya milik Moderator B.",
      category: "links",
      enabled: true,
      pemilikId: modB.id,
    },
  ];

  const semuaAturan = [...aturanBawaan, ...aturanMilikModerator];

  for (const rule of semuaAturan) {
    await prisma.moderationRule.upsert({
      where: { code: rule.code },
      update: {
        title: rule.title,
        description: rule.description,
        category: rule.category,
        pemilikId: rule.pemilikId,
      },
      create: rule,
    });
  }

  console.log(
    `Seed selesai: ${akunSintetis.length} akun sintetis (ADMIN + 2 MODERATOR) dan ${semuaAturan.length} aturan moderasi tersedia.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
