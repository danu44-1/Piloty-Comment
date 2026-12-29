import { describe, expect, it } from "vitest";
import {
  skemaPatchRule,
  skemaPostRule,
  skemaRuleQuery,
} from "./api-rule";

const ruleSah = {
  code: "blokir-judol",
  title: "Blokir Promosi Judol",
  description: "Menyaring komentar promosi perjudian daring.",
  category: "spam" as const,
  enabled: true,
};

describe("skemaPostRule (nilai sah, nilai batas, dan anti mass-assignment)", () => {
  it.each([
    ["data lengkap", ruleSah],
    ["kode tepat 2 karakter (batas bawah)", { ...ruleSah, code: "ab" }],
    ["kode tepat 50 karakter (batas atas)", { ...ruleSah, code: "a".repeat(50) }],
    ["judul tepat 1 karakter (batas bawah)", { ...ruleSah, title: "A" }],
    ["judul tepat 120 karakter (batas atas)", { ...ruleSah, title: "J".repeat(120) }],
    ["deskripsi tepat 500 karakter (batas atas)", { ...ruleSah, description: "D".repeat(500) }],
    ["spasi tepi pada judul/deskripsi di-trim", { ...ruleSah, title: "  Judul Valid  ", description: "  Deskripsi Valid  " }],
    ["enabled opsional memakai default true", {
      code: ruleSah.code,
      title: ruleSah.title,
      description: ruleSah.description,
      category: ruleSah.category,
    }],
  ])("menerima %s", (_label, data) => {
    const hasil = skemaPostRule.safeParse(data);
    expect(hasil.success).toBe(true);
    if (hasil.success) {
      expect(hasil.data.enabled).toBe(true);
    }
  });

  it.each([
    ["kode 1 karakter (di bawah batas)", { ...ruleSah, code: "a" }, "code"],
    ["kode 51 karakter (melebihi batas)", { ...ruleSah, code: "a".repeat(51) }, "code"],
    ["kode mengandung huruf besar/spasi", { ...ruleSah, code: "Kode Salah" }, "code"],
    ["judul kosong", { ...ruleSah, title: "" }, "title"],
    ["judul hanya spasi (membuktikan .trim() sebelum .min(1))", { ...ruleSah, title: "   " }, "title"],
    ["judul 121 karakter (melebihi batas)", { ...ruleSah, title: "J".repeat(121) }, "title"],
    ["deskripsi hanya spasi", { ...ruleSah, description: "   " }, "description"],
    ["deskripsi 501 karakter (melebihi batas)", { ...ruleSah, description: "D".repeat(501) }, "description"],
    ["kategori di luar pilihan", { ...ruleSah, category: "transportasi" }, "category"],
  ])("menolak %s pada field yang tepat", (_label, data, field) => {
    const hasil = skemaPostRule.safeParse(data);
    expect(hasil.success).toBe(false);
    expect(hasil.error?.issues[0]?.path).toEqual([field]);
  });

  it("menolak field tambahan pemilikId (mass assignment via z.strictObject)", () => {
    const hasil = skemaPostRule.safeParse({ ...ruleSah, pemilikId: "u-lain" });
    expect(hasil.success).toBe(false);
    expect(hasil.error?.issues[0]?.code).toBe("unrecognized_keys");
  });
});

describe("skemaPatchRule dan skemaRuleQuery", () => {
  it("skemaPatchRule menolak bodi kosong dan field tambahan pemilikId", () => {
    const kosong = skemaPatchRule.safeParse({});
    expect(kosong.success).toBe(false);

    const injeksi = skemaPatchRule.safeParse({ enabled: false, pemilikId: "u-lain" });
    expect(injeksi.success).toBe(false);
    expect(injeksi.error?.issues[0]?.code).toBe("unrecognized_keys");
  });

  it("skemaPatchRule menerima pembaruan parsial yang sah", () => {
    const hasil = skemaPatchRule.safeParse({ title: "Judul Diperbarui", enabled: false });
    expect(hasil.success).toBe(true);
  });

  it("skemaRuleQuery mentransformasi enabled dan menolak kategori/pencarian di luar batas", () => {
    const sah = skemaRuleQuery.safeParse({ category: "links", enabled: "false", q: "  scam  " });
    expect(sah.success).toBe(true);
    if (sah.success) {
      expect(sah.data).toEqual({ category: "links", enabled: false, q: "scam" });
    }

    const qPanjang = skemaRuleQuery.safeParse({ q: "x".repeat(51) });
    expect(qPanjang.success).toBe(false);
    expect(qPanjang.error?.issues[0]?.path).toEqual(["q"]);
  });
});
