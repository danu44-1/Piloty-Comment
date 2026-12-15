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
} as const satisfies Record<string, readonly Peran[]>;

export type Izin = keyof typeof IZIN;

export function boleh(p: Pick<Pengguna, "peran">, izin: Izin): boolean {
  return (IZIN[izin] as readonly Peran[]).includes(p.peran);
}

// Kepemilikan objek ModerationRule: selain ADMIN, hanya aturan milik sendiri
export function cakupanRule(p: Pick<Pengguna, "id" | "peran">) {
  return boleh(p, "rule:kelola-semua") ? {} : { pemilikId: p.id };
}
