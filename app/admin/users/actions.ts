"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { prisma } from "@/lib/db/prisma";
import { catatPeristiwaKeamanan } from "@/lib/security-log";

export type StatusUbahPeran = {
  sukses?: boolean;
  pesan?: string;
};

const SkemaUbahPeran = z.object({
  userId: z.string().trim().min(2, "ID pengguna tidak valid."),
  role: z.enum(["MODERATOR", "ADMIN"], {
    error: "Peran tidak valid.",
  }),
});

/**
 * Server Action khusus ADMIN untuk mengubah peran pengguna.
 * - Memeriksa sesi dan izin pengguna:ubah-peran di baris awal.
 * - Menolak ADMIN menurunkan perannya sendiri.
 * - Menghapus seluruh baris session milik pengguna target agar perubahan peran langsung berlaku.
 */
export async function ubahPeran(
  _sebelumnya: StatusUbahPeran,
  fd: FormData,
): Promise<StatusUbahPeran> {
  const p = await ambilSesi();
  if (!p) {
    catatPeristiwaKeamanan("access.unauthenticated", {
      rute: "action:ubahPeran",
      status: 401,
    });
    return { pesan: "Silakan masuk terlebih dahulu." };
  }

  if (!boleh(p, "pengguna:ubah-peran")) {
    catatPeristiwaKeamanan("access.forbidden", {
      rute: "action:ubahPeran",
      userId: p.id,
      peran: p.peran,
      status: 403,
    });
    return { pesan: "Akses ditolak." };
  }

  const hasil = SkemaUbahPeran.safeParse({
    userId: String(fd.get("userId") ?? ""),
    role: String(fd.get("role") ?? ""),
  });

  if (!hasil.success) {
    return { pesan: hasil.error.issues[0]?.message ?? "Masukan tidak valid." };
  }

  const { userId, role } = hasil.data;

  if (userId === p.id && role !== "ADMIN") {
    return { pesan: "Admin tidak dapat menurunkan perannya sendiri." };
  }

  const diperbarui = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!existing) return false;

    await tx.user.update({
      where: { id: userId },
      data: { role },
    });

    // Cabut seluruh sesi pengguna yang perannya diubah agar hak akses lama tidak tersisa
    await tx.session.deleteMany({
      where: { userId },
    });

    return true;
  });

  if (!diperbarui) {
    return { pesan: "Pengguna tidak ditemukan." };
  }

  catatPeristiwaKeamanan("auth.role.changed", {
    rute: "action:ubahPeran",
    userId: p.id,
    peran: p.peran,
    targetId: userId,
    alasan: `peran-diubah-ke-${role}`,
    status: 200,
  });

  revalidatePath("/admin/users");
  return {
    sukses: true,
    pesan: `Peran diperbarui ke ${role} dan sesi pengguna dicabut.`,
  };
}
