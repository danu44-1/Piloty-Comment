import fs from "node:fs";
import path from "node:path";

const envTestPath = path.join(process.cwd(), ".env.test");
if (!fs.existsSync(envTestPath)) {
  console.error(
    "Galat: berkas .env.test tidak ditemukan. Salin .env.test.example menjadi .env.test terlebih dahulu.",
  );
  process.exit(1);
}

const rawUrl = process.env.DATABASE_URL?.trim();
if (!rawUrl) {
  console.error(
    "Galat: variabel DATABASE_URL pada .env.test belum diisi.",
  );
  process.exit(1);
}

let namaDb = "";
try {
  const parsed = new URL(rawUrl);
  namaDb = parsed.pathname.replace(/^\/+/, "");
} catch {
  console.error(
    "Galat: format DATABASE_URL pada .env.test tidak valid.",
  );
  process.exit(1);
}

if (!namaDb.includes("_uji")) {
  console.error(
    "Galat: nama basis data pada DATABASE_URL tidak memuat '_uji'. Reset/seed dibatalkan demi melindungi basis data pengembangan.",
  );
  process.exit(1);
}

console.log(`Penjaga DB uji lolos: target basis data valid (${namaDb}).`);
