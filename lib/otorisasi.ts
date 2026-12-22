/**
 * Modul Otorisasi RBAC & Kepemilikan Objek AKTIF untuk Piloty Comment (v0.3).
 *
 * Prinsip:
 * - Deny by default: seluruh izin wajib terdaftar pada tabel `IZIN`.
 * - Least privilege: pengguna baru otomatis mendapat peran `MODERATOR`.
 * - Object-level ownership (anti-IDOR): `cakupanRule()` membatasi kueri MODERATOR
 *   hanya pada `ModerationRule` dengan `pemilikId === user.id`.
 *
 * Catatan: Untuk kompatibilitas historis Tugas 2 KKS (sec-0.2), referensi kebijakan
 * lama tetap tersimpan di `lib/auth/rbac.ts` dan tidak digunakan pada runtime v0.3.
 */
export type Peran = "MODERATOR" | "ADMIN";

export type Pengguna = {
  id: string;
  peran: Peran;
  name?: string;
  email?: string;
};

// Matriks akses berbasis data: izin yang tidak tercantum berarti ditolak (deny by default)
export const IZIN = {
  "rule:lihat": ["MODERATOR", "ADMIN"],
  "rule:buat": ["MODERATOR", "ADMIN"],
  "rule:ubah": ["MODERATOR", "ADMIN"],
  "rule:hapus": ["MODERATOR", "ADMIN"],
  "rule:kelola-semua": ["ADMIN"],
  "pengguna:lihat": ["ADMIN"],
  "pengguna:ubah-peran": ["ADMIN"],
  "pengguna:kelola": ["ADMIN"],
  "crypto:bundle-ekspor": ["MODERATOR", "ADMIN"],
  "crypto:bundle-verifikasi": ["MODERATOR", "ADMIN"],
  "crypto:kunci-kelola": ["ADMIN"],
  "crypto:audit-lihat": ["ADMIN"],
} as const satisfies Record<string, readonly Peran[]>;

export type Izin = keyof typeof IZIN;

export function boleh(p: Pick<Pengguna, "peran">, izin: Izin): boolean {
  return (IZIN[izin] as readonly Peran[]).includes(p.peran);
}

// Kepemilikan objek ModerationRule: selain ADMIN, hanya aturan milik sendiri
export function cakupanRule(p: Pick<Pengguna, "id" | "peran">) {
  return boleh(p, "rule:kelola-semua") ? {} : { pemilikId: p.id };
}
