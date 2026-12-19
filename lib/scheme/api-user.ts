import { z } from "zod";

/**
 * Skema validasi ID entitas User.
 * Sesuai tipe aktual database: Int autoincrement (bilangan bulat positif > 0).
 * Menolak angka 0, bilangan negatif, desimal, format eksponensial/heksadesimal, string non-numerik, dan string kosong.
 */
export const skemaId = z.preprocess(
  (v) => (typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : v),
  z
    .string({ error: "ID wajib diisi." })
    .regex(/^[1-9]\d*$/, { error: "ID harus berupa bilangan bulat positif." })
    .transform((val) => Number.parseInt(val, 10)),
);

export type MasukanId = z.infer<typeof skemaId>;

/**
 * Skema parameter rute dinamis [id].
 */
export const skemaIdParam = z.object({
  id: skemaId,
});

export type MasukanIdParam = z.infer<typeof skemaIdParam>;

/**
 * Skema validasi POST body untuk pembuatan akun User baru.
 * Mendukung alias kataSandi / password.
 */
export const skemaPostUser = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object") {
      const obj = { ...(raw as Record<string, unknown>) };
      if (obj.kataSandi === undefined && typeof obj.password === "string") {
        obj.kataSandi = obj.password;
      }
      delete obj.password;
      return obj;
    }
    return raw;
  },
  z
    .object({
      name: z
        .string({ error: "Nama harus berupa teks." })
        .trim()
        .min(2, { error: "Nama minimal 2 karakter." })
        .max(100, { error: "Nama maksimal 100 karakter." })
        .optional(),
      email: z
        .string({ error: "Email wajib diisi." })
        .trim()
        .min(1, { error: "Email wajib diisi." })
        .pipe(z.email({ error: "Format email tidak valid." })),
      kataSandi: z
        .string({ error: "Kata sandi wajib diisi." })
        .min(8, { error: "Kata sandi minimal 8 karakter." })
        .max(128, { error: "Kata sandi maksimal 128 karakter." }),
    })
    .strict(),
);

export type MasukanPostUser = z.infer<typeof skemaPostUser>;

/**
 * Skema validasi PATCH body untuk pembaruan parsial akun User.
 * Minimal satu field (email atau kataSandi) wajib disertakan.
 */
export const skemaPatchUser = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object") {
      const obj = { ...(raw as Record<string, unknown>) };
      if (obj.kataSandi === undefined && typeof obj.password === "string") {
        obj.kataSandi = obj.password;
      }
      delete obj.password;
      return obj;
    }
    return raw;
  },
  z
    .object({
      name: z
        .string({ error: "Nama harus berupa teks." })
        .trim()
        .min(2, { error: "Nama minimal 2 karakter." })
        .max(100, { error: "Nama maksimal 100 karakter." })
        .optional(),
      email: z
        .string({ error: "Email harus berupa teks." })
        .trim()
        .min(1, { error: "Email tidak boleh kosong jika diisi." })
        .pipe(z.email({ error: "Format email tidak valid." }))
        .optional(),
      kataSandi: z
        .string({ error: "Kata sandi harus berupa teks." })
        .min(8, { error: "Kata sandi minimal 8 karakter." })
        .max(128, { error: "Kata sandi maksimal 128 karakter." })
        .optional(),
    })
    .strict()
    .refine(
      (data) =>
        data.name !== undefined ||
        data.email !== undefined ||
        data.kataSandi !== undefined,
      {
        error:
          "Minimal satu field (name, email, atau kataSandi) harus disertakan untuk pembaruan.",
      },
    ),
);

export type MasukanPatchUser = z.infer<typeof skemaPatchUser>;

/**
 * Skema validasi Query Parameters koleksi User:
 * - page / halaman: bilangan bulat positif, minimal 1, default 1
 * - limit / batas: bilangan bulat positif, minimal 1, maksimal 50, default 10
 * - search / q: filter pencarian teks opsional
 * - email: filter kecocokan email opsional
 */
export const skemaUserQuery = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object") {
      const obj = { ...(raw as Record<string, unknown>) };
      if (obj.page === undefined && obj.halaman !== undefined) {
        obj.page = obj.halaman;
      }
      if (obj.limit === undefined && obj.batas !== undefined) {
        obj.limit = obj.batas;
      }
      if (obj.search === undefined && obj.q !== undefined) {
        obj.search = obj.q;
      }
      return obj;
    }
    return raw;
  },
  z.object({
    page: z.coerce
      .number({ error: "Halaman (page) harus berupa angka." })
      .int({ error: "Halaman (page) harus berupa bilangan bulat." })
      .min(1, { error: "Halaman (page) minimal bernilai 1." })
      .default(1),
    limit: z.coerce
      .number({ error: "Batas (limit) harus berupa angka." })
      .int({ error: "Batas (limit) harus berupa bilangan bulat." })
      .min(1, { error: "Batas (limit) minimal bernilai 1." })
      .max(50, { error: "Batas (limit) maksimal bernilai 50." })
      .default(10),
    search: z
      .string({ error: "Pencarian harus berupa teks." })
      .trim()
      .optional(),
    email: z
      .string({ error: "Filter email harus berupa teks." })
      .trim()
      .optional(),
  }),
);

export type MasukanUserQuery = z.infer<typeof skemaUserQuery>;
