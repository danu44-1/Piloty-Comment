import { z } from "zod";

export const KATEGORI_ATURAN = [
  "spam",
  "links",
  "keywords",
  "review",
  "custom",
] as const;

export const skemaPostRule = z.object({
  code: z
    .string({ error: "Kode aturan wajib diisi." })
    .trim()
    .min(2, { error: "Kode aturan minimal 2 karakter." })
    .max(50, { error: "Kode aturan maksimal 50 karakter." })
    .regex(/^[a-z0-9-]+$/, {
      error: "Kode aturan hanya boleh berisi huruf kecil, angka, dan tanda hubung (-).",
    }),
  title: z
    .string({ error: "Judul aturan wajib diisi." })
    .trim()
    .min(1, { error: "Judul aturan tidak boleh kosong." })
    .max(120, { error: "Judul aturan maksimal 120 karakter." }),
  description: z
    .string({ error: "Deskripsi aturan wajib diisi." })
    .trim()
    .min(1, { error: "Deskripsi aturan tidak boleh kosong." })
    .max(500, { error: "Deskripsi aturan maksimal 500 karakter." }),
  category: z.enum(KATEGORI_ATURAN, {
    error: `Kategori harus salah satu dari: ${KATEGORI_ATURAN.join(", ")}.`,
  }),
  enabled: z.boolean({ error: "Status enabled harus berupa boolean." }).default(true),
}).strict();

export const skemaPatchRule = z
  .object({
    code: z
      .string({ error: "Kode aturan harus berupa teks." })
      .trim()
      .min(2, { error: "Kode aturan minimal 2 karakter." })
      .max(50, { error: "Kode aturan maksimal 50 karakter." })
      .regex(/^[a-z0-9-]+$/, {
        error: "Kode aturan hanya boleh berisi huruf kecil, angka, dan tanda hubung (-).",
      })
      .optional(),
    title: z
      .string({ error: "Judul aturan harus berupa teks." })
      .trim()
      .min(1, { error: "Judul aturan tidak boleh kosong." })
      .max(120, { error: "Judul aturan maksimal 120 karakter." })
      .optional(),
    description: z
      .string({ error: "Deskripsi aturan harus berupa teks." })
      .trim()
      .min(1, { error: "Deskripsi aturan tidak boleh kosong." })
      .max(500, { error: "Deskripsi aturan maksimal 500 karakter." })
      .optional(),
    category: z
      .enum(KATEGORI_ATURAN, {
        error: `Kategori harus salah satu dari: ${KATEGORI_ATURAN.join(", ")}.`,
      })
      .optional(),
    enabled: z.boolean({ error: "Status enabled harus berupa boolean." }).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.code !== undefined ||
      data.title !== undefined ||
      data.description !== undefined ||
      data.category !== undefined ||
      data.enabled !== undefined,
    {
      error: "Minimal satu field aturan harus disertakan untuk pembaruan.",
    },
  );

export const skemaRuleQuery = z.object({
  category: z
    .enum(KATEGORI_ATURAN, {
      error: `Kategori harus salah satu dari: ${KATEGORI_ATURAN.join(", ")}.`,
    })
    .optional(),
  enabled: z
    .enum(["true", "false"], {
      error: "Parameter enabled harus bernilai 'true' atau 'false'.",
    })
    .transform((val) => val === "true")
    .optional(),
  q: z
    .string({ error: "Kata kunci pencarian harus berupa teks." })
    .trim()
    .max(50, { error: "Kata kunci pencarian maksimal 50 karakter." })
    .optional(),
});
