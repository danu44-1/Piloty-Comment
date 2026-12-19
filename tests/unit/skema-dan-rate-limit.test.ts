import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { skemaPatchRule, skemaPostRule } from "@/lib/scheme/api-rule";
import { skemaPatchUser, skemaPostUser } from "@/lib/scheme/api-user";
import { skemaYoutubeVideoId } from "@/lib/eksternal/youtube";
import {
  bersihkanSemuaBatasLogin,
  catatGagalLogin,
  JENDELA_LOGIN_MS,
  MAKS_PERCOBAAN_LOGIN,
  periksaBatasLogin,
  resetBatasLogin,
} from "@/lib/rate-limit";

describe("Validasi Skema Zod & Anti Mass-Assignment", () => {
  const ruleSah = {
    code: "blokir-judol",
    title: "Blokir Promosi Judol",
    description: "Menyaring komentar promosi perjudian daring.",
    category: "spam" as const,
    enabled: true,
  };

  it("menerima payload ModerationRule yang sah", () => {
    expect(skemaPostRule.safeParse(ruleSah).success).toBe(true);
  });

  it.each([
    ["injeksi pemilikId asing (mass assignment)", { ...ruleSah, pemilikId: "seed-admin" }],
    ["kode mengandung spasi/huruf besar", { ...ruleSah, code: "Kode Salah" }],
    ["judul kosong", { ...ruleSah, title: "   " }],
    ["kategori tidak dikenal", { ...ruleSah, category: "lainnya" }],
  ])("skemaPostRule menolak %s", (_label, payload) => {
    expect(skemaPostRule.safeParse(payload).success).toBe(false);
  });

  it("skemaPatchRule menolak bodi kosong dan field asing pemilikId", () => {
    expect(skemaPatchRule.safeParse({}).success).toBe(false);
    expect(
      skemaPatchRule.safeParse({ enabled: false, pemilikId: "seed-admin" }).success,
    ).toBe(false);
  });

  it("skemaPostUser & skemaPatchUser menolak injeksi field role=ADMIN", () => {
    expect(
      skemaPostUser.safeParse({
        email: "baru@piloty.test",
        kataSandi: "PasswordKuat123!",
        role: "ADMIN",
      }).success,
    ).toBe(false);

    expect(
      skemaPatchUser.safeParse({
        name: "Diubah",
        role: "ADMIN",
      }).success,
    ).toBe(false);
  });

  it("skemaYoutubeVideoId menolak upaya SSRF dan karakter tidak valid", () => {
    expect(skemaYoutubeVideoId.safeParse("dQw4w9WgXcQ").success).toBe(true);
    expect(
      skemaYoutubeVideoId.safeParse("http://169.254.169.254/latest/meta-data").success,
    ).toBe(false);
    expect(skemaYoutubeVideoId.safeParse("../../etc/passwd").success).toBe(false);
    expect(skemaYoutubeVideoId.safeParse("short").success).toBe(false);
  });
});

describe("Rate Limiter Login (OWASP A07:2025)", () => {
  beforeEach(() => {
    bersihkanSemuaBatasLogin();
  });

  it("menolak percobaan ke-6 setelah 5 kegagalan beruntun dalam 1 menit", () => {
    const kunci = "korban@piloty.test|127.0.0.1";
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < MAKS_PERCOBAAN_LOGIN; i++) {
      expect(periksaBatasLogin(kunci, t0 + i * 1000).diizinkan).toBe(true);
      catatGagalLogin(kunci, t0 + i * 1000);
    }

    const keenam = periksaBatasLogin(kunci, t0 + 10_000);
    expect(keenam.diizinkan).toBe(false);
    expect(keenam.sisaDetik).toBeGreaterThan(0);

    // Setelah jendela waktu berlalu, akses kembali dibuka
    const setelahJendela = periksaBatasLogin(kunci, t0 + JENDELA_LOGIN_MS + 10_000);
    expect(setelahJendela.diizinkan).toBe(true);
  });

  it("resetBatasLogin mengosongkan hitungan kegagalan setelah login berhasil", () => {
    const kunci = "sukses@piloty.test|127.0.0.1";
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < MAKS_PERCOBAAN_LOGIN; i++) {
      catatGagalLogin(kunci, t0 + i * 500);
    }
    expect(periksaBatasLogin(kunci, t0 + 3000).diizinkan).toBe(false);

    resetBatasLogin(kunci);
    expect(periksaBatasLogin(kunci, t0 + 3000).diizinkan).toBe(true);
  });
});
