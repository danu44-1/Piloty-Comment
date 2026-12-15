import "dotenv/config";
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
  // Seeding aturan moderasi bawaan Piloty Comment secara idempoten.
  // Aturan tanpa pemilikId (null) menjadi aturan bawaan sistem yang hanya dapat dikelola ADMIN.
  const aturanBawaan = [
    {
      code: "spam",
      title: "Spam detection",
      description: "Detect repetitive comments and promotional spam.",
      category: "spam",
      enabled: true,
    },
    {
      code: "links",
      title: "Suspicious links",
      description: "Flag comments containing suspicious URLs.",
      category: "links",
      enabled: true,
    },
    {
      code: "words",
      title: "Blocked keywords",
      description: "Block comments containing restricted words.",
      category: "keywords",
      enabled: true,
    },
    {
      code: "review",
      title: "Manual review",
      description: "Send uncertain comments for manual moderation.",
      category: "review",
      enabled: true,
    },
  ];

  for (const rule of aturanBawaan) {
    await prisma.moderationRule.upsert({
      where: { code: rule.code },
      update: {},
      create: rule,
    });
  }

  console.log(`Aturan moderasi bawaan tersedia (${aturanBawaan.length} aturan).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
