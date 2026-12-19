/**
 * Pembatas percobaan login in-memory dengan jendela geser (sliding window)
 * untuk mitigasi brute-force pada formulir masuk (OWASP A07:2025).
 *
 * Catatan keterbatasan (didokumentasikan di docs/keamanan.md):
 * Penyimpanan in-memory berlaku per proses Node.js; untuk deployment multi-instance
 * di Final Project direkomendasikan pemindahan ke Redis/Upstash.
 */
export const MAKS_PERCOBAAN_LOGIN = 5;
export const JENDELA_LOGIN_MS = 60_000; // 1 menit

const catatanPercobaan = new Map<string, number[]>();

function bersihkanKedaluwarsa(timestamps: number[], sekarang: number): number[] {
  const batas = sekarang - JENDELA_LOGIN_MS;
  return timestamps.filter((t) => t > batas);
}

/**
 * Memeriksa apakah kunci (mis. email + IP) sudah melampaui batas percobaan gagal.
 */
export function periksaBatasLogin(
  kunci: string,
  sekarang: number = Date.now(),
): { diizinkan: boolean; sisaDetik: number; jumlahGagal: number } {
  const aktif = bersihkanKedaluwarsa(catatanPercobaan.get(kunci) ?? [], sekarang);
  if (aktif.length === 0) {
    catatanPercobaan.delete(kunci);
  } else {
    catatanPercobaan.set(kunci, aktif);
  }

  if (aktif.length >= MAKS_PERCOBAAN_LOGIN) {
    const palingLama = aktif[0];
    const sisaMs = Math.max(1_000, JENDELA_LOGIN_MS - (sekarang - palingLama));
    return {
      diizinkan: false,
      sisaDetik: Math.ceil(sisaMs / 1_000),
      jumlahGagal: aktif.length,
    };
  }

  return { diizinkan: true, sisaDetik: 0, jumlahGagal: aktif.length };
}

/**
 * Mencatat satu kegagalan login untuk kunci tertentu.
 */
export function catatGagalLogin(
  kunci: string,
  sekarang: number = Date.now(),
): number {
  const aktif = bersihkanKedaluwarsa(catatanPercobaan.get(kunci) ?? [], sekarang);
  aktif.push(sekarang);
  catatanPercobaan.set(kunci, aktif);
  return aktif.length;
}

/**
 * Mereset hitungan gagal setelah login berhasil.
 */
export function resetBatasLogin(kunci: string): void {
  catatanPercobaan.delete(kunci);
}

/**
 * Khusus pengujian otomatis: mengosongkan seluruh state rate limiter.
 */
export function bersihkanSemuaBatasLogin(): void {
  catatanPercobaan.clear();
}
