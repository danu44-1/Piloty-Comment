import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { skemaPatchUser, skemaPostUser, skemaId, skemaUserQuery } from "@/lib/scheme/api-user";
import {
  skemaChannelQuery,
  skemaExportBundle,
  skemaRevokeKey,
  skemaRotateKey,
  skemaVerifyBundle,
} from "@/lib/scheme/api-crypto";
import { skemaYoutubeVideoId } from "@/lib/eksternal/youtube";
import {
  bersihkanSemuaBatasLogin,
  catatGagalLogin,
  JENDELA_LOGIN_MS,
  MAKS_PERCOBAAN_LOGIN,
  periksaBatasLogin,
  resetBatasLogin,
} from "@/lib/rate-limit";

describe("Validasi Skema User, Kriptografi, & YouTube (Anti Mass-Assignment & Anti-SSRF)", () => {
  it("skemaPostUser & skemaPatchUser menolak injeksi field role=ADMIN", () => {
    const postInjeksi = skemaPostUser.safeParse({
      email: "baru@uji.local",
      kataSandi: "PasswordKuat123!",
      role: "ADMIN",
    });
    expect(postInjeksi.success).toBe(false);

    const patchInjeksi = skemaPatchUser.safeParse({
      name: "Diubah",
      role: "ADMIN",
    });
    expect(patchInjeksi.success).toBe(false);
  });

  it.each([
    ["ID valid positif", "42", true],
    ["ID nol ditolak", "0", false],
    ["ID negatif ditolak", "-5", false],
    ["ID non-numerik ditolak", "abc", false],
  ])("skemaId: %s", (_label, input, expected) => {
    expect(skemaId.safeParse(input).success).toBe(expected);
  });

  it("skemaUserQuery mendukung alias halaman/batas/q dan menolak limit > 50", () => {
    const sah = skemaUserQuery.safeParse({ halaman: "2", batas: "20", q: "admin" });
    expect(sah.success).toBe(true);
    if (sah.success) {
      expect(sah.data).toEqual({ page: 2, limit: 20, search: "admin", email: undefined });
    }

    const terlaluBesar = skemaUserQuery.safeParse({ limit: "51" });
    expect(terlaluBesar.success).toBe(false);
    expect(terlaluBesar.error?.issues[0]?.path).toEqual(["limit"]);
  });

  it("skema API kriptografi menolak field asing dan nilai di luar batas", () => {
    expect(skemaChannelQuery.safeParse({ channelId: "UC_valid_01" }).success).toBe(true);
    expect(skemaChannelQuery.safeParse({ channelId: "ab" }).success).toBe(false);
    expect(skemaRotateKey.safeParse({ channelId: "UC_valid_01", role: "ADMIN" }).success).toBe(false);

    const revokeSalah = skemaRevokeKey.safeParse({ channelId: "UC_valid_01", kid: 0 });
    expect(revokeSalah.success).toBe(false);
    expect(revokeSalah.error?.issues[0]?.path).toEqual(["kid"]);

    const exportHexSalah = skemaExportBundle.safeParse({
      channelId: "UC_valid_01",
      recipientX25519PubHex: "zzzz",
    });
    expect(exportHexSalah.success).toBe(false);
    expect(exportHexSalah.error?.issues[0]?.path).toEqual(["recipientX25519PubHex"]);

    const verifyPendek = skemaVerifyBundle.safeParse({
      channelId: "UC_valid_01",
      expectedKid: 1,
      packetBase64: "terlalu-pendek",
    });
    expect(verifyPendek.success).toBe(false);
    expect(verifyPendek.error?.issues[0]?.path).toEqual(["packetBase64"]);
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
    const kunci = "korban@uji.local|127.0.0.1";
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
    const kunci = "sukses@uji.local|127.0.0.1";
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < MAKS_PERCOBAAN_LOGIN; i++) {
      catatGagalLogin(kunci, t0 + i * 500);
    }
    expect(periksaBatasLogin(kunci, t0 + 3000).diizinkan).toBe(false);

    resetBatasLogin(kunci);
    expect(periksaBatasLogin(kunci, t0 + 3000).diizinkan).toBe(true);
  });
});
