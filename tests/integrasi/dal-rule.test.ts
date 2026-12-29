import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  ambilRuleMilik,
  buatRuleMilik,
  cariRule,
  daftarRuleMilik,
  hapusRuleMilik,
  ubahRuleMilik,
} from "@/lib/layanan/rules";
import type { Pengguna } from "@/lib/otorisasi";
import { bersihkanDb, buatAkunUji, buatRuleUji } from "../fixture";

let modA: Pengguna;
let modB: Pengguna;
let admin: Pengguna;

beforeEach(async () => {
  await bersihkanDb();
  modA = await buatAkunUji("moderator-a", "MODERATOR");
  modB = await buatAkunUji("moderator-b", "MODERATOR");
  admin = await buatAkunUji("admin", "ADMIN");
  await buatRuleUji(modA.id, "Filter Promosi Scam A", {
    code: "scam-mod-a",
    kategori: "spam",
  });
});

describe("DAL ModerationRule (lib/layanan/rules.ts) terhadap basis data uji", () => {
  it("daftarRuleMilik hanya mengembalikan aturan milik pemanggil untuk MODERATOR", async () => {
    await buatRuleUji(modB.id, "Blokir Phishing B", {
      code: "phishing-mod-b",
      kategori: "links",
    });

    const hasilA = await daftarRuleMilik(modA);
    expect(hasilA.map((r) => r.title)).toEqual(["Filter Promosi Scam A"]);

    const hasilFilter = await daftarRuleMilik(modA, {
      category: "links",
      enabled: true,
    });
    expect(hasilFilter).toEqual([]);

    const hasilAdmin = await daftarRuleMilik(admin);
    expect(hasilAdmin).toHaveLength(2);
  });

  it("ambilRuleMilik mengembalikan null untuk aturan milik pengguna lain (anti-IDOR)", async () => {
    const milikB = await buatRuleUji(modB.id, "Aturan Rahasia B", {
      code: "rahasia-mod-b",
    });

    expect(await ambilRuleMilik(modA, milikB.id)).toBeNull();
    expect((await ambilRuleMilik(modB, milikB.id))?.title).toBe(
      "Aturan Rahasia B",
    );
    expect((await ambilRuleMilik(admin, milikB.id))?.title).toBe(
      "Aturan Rahasia B",
    );
  });

  it("buatRuleMilik selalu menautkan pemilikId dari sesi pemanggil", async () => {
    const baru = await buatRuleMilik(modA, {
      code: "kata-kasar-a",
      title: "Saring Kata Kasar",
      description: "Data sintetis dibuat lewat DAL.",
      category: "keywords",
      enabled: true,
    });

    expect(baru.pemilikId).toBe(modA.id);
    expect(baru.code).toBe("kata-kasar-a");
  });

  it("ubahRuleMilik menolak pembaruan aturan milik pengguna lain (mengembalikan null & data utuh)", async () => {
    const milikB = await buatRuleUji(modB.id, "Judul Asli B", {
      code: "asli-mod-b",
    });

    const gagal = await ubahRuleMilik(modA, milikB.id, {
      title: "Dibajak A",
      enabled: false,
    });
    expect(gagal).toBeNull();

    const diDb = await prisma.moderationRule.findUnique({
      where: { id: milikB.id },
    });
    expect(diDb?.title).toBe("Judul Asli B");
    expect(diDb?.enabled).toBe(true);

    const berhasil = await ubahRuleMilik(modB, milikB.id, {
      title: "Judul Diperbarui B",
    });
    expect(berhasil?.title).toBe("Judul Diperbarui B");
  });

  it("hapusRuleMilik terhadap aturan milik pengguna lain mengembalikan false dan tidak menghapus apa pun", async () => {
    const milikB = await buatRuleUji(modB.id, "Jangan Dihapus B", {
      code: "jangan-hapus-b",
    });

    expect(await hapusRuleMilik(modA, milikB.id)).toBe(false);
    expect(
      await prisma.moderationRule.count({ where: { id: milikB.id } }),
    ).toBe(1);

    expect(await hapusRuleMilik(modB, milikB.id)).toBe(true);
    expect(
      await prisma.moderationRule.count({ where: { id: milikB.id } }),
    ).toBe(0);
  });

  it("cariRule hanya mengembalikan aturan aktif dalam cakupan pemilik dan kebal payload SQLi", async () => {
    await buatRuleUji(modA.id, "Aturan Nonaktif A", {
      code: "nonaktif-a",
      enabled: false,
    });
    await buatRuleUji(modB.id, "Filter Promosi Scam B", {
      code: "scam-mod-b",
      enabled: true,
    });

    const cocok = await cariRule(modA, "scam");
    expect(cocok.map((r) => r.code)).toEqual(["scam-mod-a"]);

    const sqli = await cariRule(modA, "%' OR 1=1 --");
    expect(sqli).toEqual([]);
  });
});
