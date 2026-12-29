import { describe, expect, it, vi } from "vitest";
import { buatRule, hapusRule, ubahStatusRule, type StatusAksiRule } from "./actions";
import { ambilSesi } from "@/lib/dal";
import {
  buatRuleMilik,
  hapusRuleMilik,
  ubahRuleMilik,
} from "@/lib/layanan/rules";
import { syncRulesMutationInBackground } from "@/lib/crypto/service";
import { catatPeristiwaKeamanan } from "@/lib/security-log";
import { revalidatePath, revalidateTag } from "next/cache";

vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));
vi.mock("@/lib/layanan/rules", () => ({
  buatRuleMilik: vi.fn(),
  hapusRuleMilik: vi.fn(),
  ubahRuleMilik: vi.fn(),
}));
vi.mock("@/lib/crypto/service", () => ({
  syncRulesMutationInBackground: vi.fn(),
}));
vi.mock("@/lib/security-log", () => ({
  catatPeristiwaKeamanan: vi.fn(),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

function form(isi: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(isi)) fd.set(k, v);
  return fd;
}

const awal: StatusAksiRule = {};
const ruleSah = {
  code: "anti-scam-unit",
  title: "Blokir Promosi Scam",
  description: "Data sintetis untuk unit test Server Action.",
  category: "spam",
  enabled: "true",
};

const syncMockHasil = {
  bundle: { channelId: "UC_piloty_default", kid: 1 },
} as Awaited<ReturnType<typeof syncRulesMutationInBackground>>;

describe("Server Action buatRule (unit test terisolasi dengan vi.mock)", () => {
  it("tanpa sesi: ditolak dan DAL tidak dipanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);

    const hasil = await buatRule(awal, form(ruleSah));

    expect(hasil).toEqual({ pesan: "Silakan masuk terlebih dahulu." });
    expect(buatRuleMilik).not.toHaveBeenCalled();
    expect(syncRulesMutationInBackground).not.toHaveBeenCalled();
  });

  it("masukan tidak valid: ditolak Zod dan DAL tidak dipanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "MODERATOR" });

    const hasil = await buatRule(awal, form({ ...ruleSah, title: "   " }));

    expect(hasil.sukses).toBeUndefined();
    expect(hasil.pesan).toBe("Judul aturan tidak boleh kosong.");
    expect(buatRuleMilik).not.toHaveBeenCalled();
  });

  it("pemilik diambil dari sesi, bukan dari formulir (pemilikId liar diabaikan)", async () => {
    const sesiMod1 = { id: "u-1", peran: "MODERATOR" as const };
    vi.mocked(ambilSesi).mockResolvedValue(sesiMod1);
    vi.mocked(buatRuleMilik).mockResolvedValue({
      id: 101,
      code: ruleSah.code,
      title: ruleSah.title,
      description: ruleSah.description,
      category: ruleSah.category,
      enabled: true,
      pemilikId: "u-1",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    vi.mocked(syncRulesMutationInBackground).mockResolvedValue(syncMockHasil);

    const hasil = await buatRule(
      awal,
      form({ ...ruleSah, pemilikId: "u-2" }),
    );

    expect(hasil).toEqual({ sukses: true, pesan: "Aturan tersimpan." });
    expect(buatRuleMilik).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u-1", peran: "MODERATOR" }),
      expect.objectContaining({
        code: ruleSah.code,
        title: ruleSah.title,
        category: "spam",
        enabled: true,
      }),
    );
    expect(syncRulesMutationInBackground).toHaveBeenCalledWith({
      actorId: "u-1",
      mutationAction: "CREATE",
    });
    expect(catatPeristiwaKeamanan).toHaveBeenCalledWith(
      "crypto.bundle.verified",
      expect.objectContaining({ rute: "action:buatRule", userId: "u-1", status: 201 }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/rules");
    expect(revalidateTag).toHaveBeenCalledWith("rules", "max");
  });
});

describe("Server Action hapusRule & ubahStatusRule (unit test dengan vi.mock)", () => {
  it("hapusRule menolak ID tidak valid tanpa memanggil DAL", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "MODERATOR" });

    const hasil = await hapusRule(awal, form({ id: "bukan-angka" }));

    expect(hasil).toEqual({ pesan: "ID aturan tidak valid." });
    expect(hapusRuleMilik).not.toHaveBeenCalled();
  });

  it("hapusRule mengembalikan pesan tidak ditemukan bila DAL mengembalikan false (IDOR)", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "MODERATOR" });
    vi.mocked(hapusRuleMilik).mockResolvedValue(false);

    const hasil = await hapusRule(awal, form({ id: "9002" }));

    expect(hasil).toEqual({ pesan: "Aturan tidak ditemukan." });
    expect(hapusRuleMilik).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u-1" }),
      9002,
    );
    expect(syncRulesMutationInBackground).not.toHaveBeenCalled();
  });

  it("ubahStatusRule tanpa sesi ditolak dan tidak memanggil DAL", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);

    const hasil = await ubahStatusRule(awal, form({ id: "10", enabled: "false" }));

    expect(hasil).toEqual({ pesan: "Silakan masuk terlebih dahulu." });
    expect(ubahRuleMilik).not.toHaveBeenCalled();
  });

  it("ubahStatusRule sah memperbarui status menggunakan sesi pemanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "MODERATOR" });
    vi.mocked(ubahRuleMilik).mockResolvedValue({
      id: 10,
      code: "rule-10",
      title: "Rule 10",
      description: "Deskripsi",
      category: "custom",
      enabled: false,
      pemilikId: "u-1",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    vi.mocked(syncRulesMutationInBackground).mockResolvedValue(syncMockHasil);

    const hasil = await ubahStatusRule(awal, form({ id: "10", enabled: "false" }));

    expect(hasil).toEqual({ sukses: true, pesan: "Status aturan diperbarui." });
    expect(ubahRuleMilik).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u-1" }),
      10,
      { enabled: false },
    );
    expect(revalidateTag).toHaveBeenCalledWith("rules", "max");
  });
});
