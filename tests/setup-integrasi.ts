import { afterAll, vi } from "vitest";

// DAL dan lib/db/prisma mengimpor "server-only"; di Vitest paket ini ditiru agar tidak melempar galat
vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";

const rawUrl = process.env.DATABASE_URL ?? "";
let namaDb = "";
try {
  namaDb = new URL(rawUrl).pathname.replace(/^\/+/, "");
} catch {
  namaDb = "";
}

if (!namaDb.includes("_uji")) {
  throw new Error(
    "DATABASE_URL bukan basis data uji (nama basis data wajib memuat '_uji'). Periksa .env.test.",
  );
}

afterAll(async () => {
  await prisma.$disconnect();
});
