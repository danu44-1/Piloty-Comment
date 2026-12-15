"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAPIError } from "better-auth/api";
import { auth } from "@/lib/auth";
import { skemaMasuk } from "@/lib/scheme/login";
import type { StatusForm } from "@/lib/status-form";

function nilaiTeks(formData: FormData, nama: string) {
  const nilai = formData.get(nama);
  return typeof nilai === "string" ? nilai : "";
}

export async function masuk(
  _sebelumnya: StatusForm,
  formData: FormData,
): Promise<StatusForm> {
  const email = nilaiTeks(formData, "email");
  const hasil = skemaMasuk.safeParse({
    email,
    kataSandi: nilaiTeks(formData, "kataSandi"),
  });

  const nilai = { email };

  // Pesan galat dibuat netral agar penyerang tidak dapat menebak email terdaftar
  if (!hasil.success) {
    return {
      pesan: "Email atau kata sandi salah.",
      nilai,
    };
  }

  try {
    await auth.api.signInEmail({
      body: {
        email: hasil.data.email.toLowerCase(),
        password: hasil.data.kataSandi,
      },
    });
  } catch (error) {
    if (isAPIError(error)) {
      return {
        pesan: "Email atau kata sandi salah.",
        nilai,
      };
    }
    throw error;
  }

  // redirect() di luar try agar NEXT_REDIRECT tidak tertangkap catch
  redirect("/rules");
}

export async function keluar() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/auth/login");
}
