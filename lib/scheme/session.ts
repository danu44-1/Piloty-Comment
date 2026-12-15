import "server-only";

import { prisma } from "@/lib/db/prisma";

export type InfoSesi = {
  id: string;
  expiresAt: Date;
  createdAt: Date;
  userAgent: string | null;
};

/** Read: Ambil daftar seluruh sesi aktif milik user dari tabel session Better Auth (DTO minimal tanpa token). */
export async function ambilDaftarSesi(userId: string): Promise<InfoSesi[]> {
  return prisma.session.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      expiresAt: true,
      createdAt: true,
      userAgent: true,
    },
  });
}

/** Update: Perpanjang masa aktif sesi saat ini di database (berkepemilikan). */
export async function perpanjangSesiMilik(
  sessionId: string,
  userId: string,
  tambahanHari = 7,
): Promise<boolean> {
  const batasWaktuBaru = new Date(
    Date.now() + tambahanHari * 24 * 60 * 60 * 1000,
  );
  const hasil = await prisma.session.updateMany({
    where: { id: sessionId, userId },
    data: { expiresAt: batasWaktuBaru },
  });
  return hasil.count > 0;
}

/** Delete: Cabut sesi tertentu milik user berdasarkan sessionId dan userId (anti-IDOR). */
export async function hapusSesiById(
  sessionId: string,
  userId: string,
): Promise<boolean> {
  const hasil = await prisma.session.deleteMany({
    where: { id: sessionId, userId },
  });
  return hasil.count > 0;
}
