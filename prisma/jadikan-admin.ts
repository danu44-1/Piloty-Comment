import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL wajib diisi untuk menjalankan jadikan-admin.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const email = process.argv[2]?.trim().toLowerCase();

async function main() {
  if (!email) {
    throw new Error("Pakai: npx tsx prisma/jadikan-admin.ts <email>");
  }

  const u = await prisma.user.update({
    where: { email },
    data: { role: "ADMIN" },
    select: { id: true, name: true, email: true, role: true },
  });

  console.log("Peran diperbarui:", u);
}

main()
  .catch((error) => {
    console.error("Gagal memperbarui peran:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
