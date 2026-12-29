import { prisma } from "@/lib/db/prisma";
import { bersihkanDb, buatAkunUji, buatRuleUji } from "../tests/fixture";

async function main() {
  await bersihkanDb();

  const mod1 = await buatAkunUji("moderator1", "MODERATOR");
  const mod2 = await buatAkunUji("moderator2", "MODERATOR");
  await buatAkunUji("admin", "ADMIN");

  // Aturan bawaan sistem (pemilikId = null, hanya dikelola ADMIN)
  await buatRuleUji(null, "Spam detection", {
    id: 1,
    code: "spam",
    kategori: "spam",
    deskripsi: "Detect repetitive comments and promotional spam.",
  });
  await buatRuleUji(null, "Suspicious links", {
    id: 2,
    code: "links",
    kategori: "links",
    deskripsi: "Flag comments containing suspicious URLs.",
  });

  // Aturan berkepemilikan dengan ID tetap 9001 dan 9002 agar uji IDOR deterministik
  await buatRuleUji(mod1.id, "Filter Promosi Scam (Mod 1)", {
    id: 9001,
    code: "anti-scam-mod-1",
    kategori: "spam",
    deskripsi: "Data sintetis milik moderator1 untuk uji E2E.",
  });
  await buatRuleUji(mod2.id, "Blokir Tautan Phishing (Mod 2)", {
    id: 9002,
    code: "anti-phishing-mod-2",
    kategori: "links",
    deskripsi: "Data sintetis milik moderator2 untuk uji anti-IDOR.",
  });

  // Sinkronkan sequence autoincrement PostgreSQL agar insert baru saat E2E dimulai dari 9003
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"ModerationRule"', 'id'), COALESCE((SELECT MAX(id) FROM "ModerationRule"), 1), true);`,
  );

  console.log(
    "Seed uji selesai: 3 akun sintetis (@uji.local) dan 4 aturan moderasi (ID tetap 9001 & 9002).",
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
