"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { isAPIError } from "better-auth/api";
import { auth } from "@/lib/auth";
import { skemaDaftar } from "@/lib/scheme/signup";
import type { StatusForm } from "@/lib/status-form";

function nilaiTeks(formData: FormData, nama: string) {
  const nilai = formData.get(nama);
  return typeof nilai === "string" ? nilai : "";
}

export async function daftar(
  _sebelumnya: StatusForm,
  formData: FormData,
): Promise<StatusForm> {
  const nilai = {
    nama: nilaiTeks(formData, "nama"),
    email: nilaiTeks(formData, "email"),
  };

  // Zod hanya mengambil field yang dikenal dan membuang field liar seperti role
  const hasil = skemaDaftar.safeParse({
    nama: nilai.nama,
    email: nilai.email,
    kataSandi: nilaiTeks(formData, "kataSandi"),
    konfirmasiKataSandi: nilaiTeks(formData, "konfirmasiKataSandi"),
  });

  if (!hasil.success) {
    return {
      galat: z.flattenError(hasil.error).fieldErrors,
      nilai,
    };
  }

  try {
    await auth.api.signUpEmail({
      body: {
        name: hasil.data.nama,
        email: hasil.data.email.toLowerCase(),
        password: hasil.data.kataSandi,
      },
    });
  } catch (error) {
    if (isAPIError(error)) {
      return {
        pesan: "Pendaftaran gagal. Gunakan email lain.",
        nilai,
      };
    }
    throw error;
  }

  // redirect() di luar try agar NEXT_REDIRECT tidak tertangkap catch
  redirect("/rules");
}
