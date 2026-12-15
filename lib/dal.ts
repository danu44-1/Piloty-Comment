import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import type { Pengguna } from "@/lib/otorisasi";

export type SesiLengkap = Pengguna & {
  name: string;
  email: string;
  sessionId: string;
  sessionToken: string;
  expiresAt: Date;
};

/**
 * Data Access Layer (DAL): membaca dan memverifikasi sesi asli dari Better Auth.
 * Nilai role selain "ADMIN" dipetakan secara defensif ke "MODERATOR" (least privilege).
 */
export const ambilSesi = cache(async (): Promise<Pengguna | null> => {
  const sesi = await auth.api.getSession({ headers: await headers() });
  if (!sesi) return null;
  return {
    id: sesi.user.id,
    name: sesi.user.name,
    email: sesi.user.email,
    peran: sesi.user.role === "ADMIN" ? "ADMIN" : "MODERATOR",
  };
});

export const ambilSesiLengkap = cache(async (): Promise<SesiLengkap | null> => {
  const sesi = await auth.api.getSession({ headers: await headers() });
  if (!sesi) return null;
  return {
    id: sesi.user.id,
    name: sesi.user.name,
    email: sesi.user.email,
    peran: sesi.user.role === "ADMIN" ? "ADMIN" : "MODERATOR",
    sessionId: sesi.session.id,
    sessionToken: sesi.session.token,
    expiresAt: new Date(sesi.session.expiresAt),
  };
});

/** Untuk halaman terproteksi: tanpa sesi sah langsung dialihkan ke /auth/login. */
export async function sesiWajib(): Promise<Pengguna> {
  const p = await ambilSesi();
  if (!p) redirect("/auth/login");
  return p;
}
