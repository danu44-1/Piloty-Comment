"use server";

import { z } from "zod";
import { revalidatePath, revalidateTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { skemaPostRule } from "@/lib/scheme/api-rule";
import {
  buatRuleMilik,
  hapusRuleMilik,
  ubahRuleMilik,
} from "@/lib/layanan/rules";

export type StatusAksiRule = {
  sukses?: boolean;
  pesan?: string;
};

const IdRule = z.coerce.number().int().positive();

export async function buatRule(
  _sebelumnya: StatusAksiRule,
  fd: FormData,
): Promise<StatusAksiRule> {
  const p = await ambilSesi(); // 1. sesi
  if (!p) return { pesan: "Silakan masuk terlebih dahulu." };

  if (!boleh(p, "rule:buat")) {
    // 2. izin
    return { pesan: "Akses ditolak." };
  }

  // 3. validasi Zod (tanpa pemilikId; pemilikId selalu dari sesi)
  const raw = {
    code: String(fd.get("code") ?? ""),
    title: String(fd.get("title") ?? ""),
    description: String(fd.get("description") ?? ""),
    category: String(fd.get("category") ?? "custom"),
    enabled: fd.get("enabled") !== "false",
  };

  const h = skemaPostRule.safeParse(raw);
  if (!h.success) {
    return {
      pesan: h.error.issues[0]?.message ?? "Periksa kembali isian formulir.",
    };
  }

  try {
    // 4. mutasi berkepemilikan
    await buatRuleMilik(p, h.data);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { pesan: "Kode aturan sudah digunakan. Gunakan kode lain." };
    }
    throw error;
  }

  revalidatePath("/rules");
  revalidateTag("rules", "max");
  return { sukses: true, pesan: "Aturan tersimpan." };
}

export async function hapusRule(
  _sebelumnya: StatusAksiRule,
  fd: FormData,
): Promise<StatusAksiRule> {
  const p = await ambilSesi(); // 1. sesi
  if (!p) return { pesan: "Silakan masuk terlebih dahulu." };

  if (!boleh(p, "rule:hapus")) {
    // 2. izin
    return { pesan: "Akses ditolak." };
  }

  const id = IdRule.safeParse(fd.get("id")); // 3. validasi
  if (!id.success) return { pesan: "ID aturan tidak valid." };

  const terhapus = await hapusRuleMilik(p, id.data); // 4. kepemilikan di kueri
  if (!terhapus) return { pesan: "Aturan tidak ditemukan." };

  revalidatePath("/rules");
  revalidateTag("rules", "max");
  return { sukses: true, pesan: "Aturan dihapus." };
}

export async function ubahStatusRule(
  _sebelumnya: StatusAksiRule,
  fd: FormData,
): Promise<StatusAksiRule> {
  const p = await ambilSesi(); // 1. sesi
  if (!p) return { pesan: "Silakan masuk terlebih dahulu." };

  if (!boleh(p, "rule:ubah")) {
    // 2. izin
    return { pesan: "Akses ditolak." };
  }

  const id = IdRule.safeParse(fd.get("id")); // 3. validasi
  if (!id.success) return { pesan: "ID aturan tidak valid." };

  const enabled = fd.get("enabled") === "true";

  const diperbarui = await ubahRuleMilik(p, id.data, { enabled }); // 4. kepemilikan di kueri
  if (!diperbarui) return { pesan: "Aturan tidak ditemukan." };

  revalidatePath("/rules");
  revalidateTag("rules", "max");
  return { sukses: true, pesan: "Status aturan diperbarui." };
}
