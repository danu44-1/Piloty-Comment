"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAPIError } from "better-auth/api";
import { auth } from "@/lib/auth";
import {
  catatGagalLogin,
  periksaBatasLogin,
  resetBatasLogin,
} from "@/lib/rate-limit";
import {
  catatPeristiwaKeamanan,
  ekstrakIpKlien,
  samarkanAkun,
} from "@/lib/security-log";
import { skemaMasuk } from "@/lib/scheme/login";
import type { StatusForm } from "@/lib/status-form";

function nilaiTeks(formData: FormData, nama: string) {
  const nilai = formData.get(nama);
  return typeof nilai === "string" ? nilai : "";
}

async function konteksLogin(email: string): Promise<{
  ip: string;
  kunci: string;
  account?: string;
}> {
  const hdrs = await headers();
  const ip = ekstrakIpKlien(hdrs);
  return {
    ip,
    kunci: `${email.trim().toLowerCase()}|${ip}`,
    account: samarkanAkun(email),
  };
}

export async function masuk(
  _sebelumnya: StatusForm,
  formData: FormData,
): Promise<StatusForm> {
  const email = nilaiTeks(formData, "email");
  const nilai = { email };
  const { ip, kunci, account } = await konteksLogin(email);

  const batas = periksaBatasLogin(kunci);
  if (!batas.diizinkan) {
    catatPeristiwaKeamanan("auth.login.rate_limited", {
      rute: "/auth/login",
      ip,
      account,
      alasan: `melebihi batas percobaan (tunggu ${batas.sisaDetik} detik)`,
      status: 429,
    });
    return {
      pesan: `Terlalu banyak percobaan masuk gagal. Coba lagi dalam ${batas.sisaDetik} detik.`,
      nilai,
    };
  }

  const hasil = skemaMasuk.safeParse({
    email,
    kataSandi: nilaiTeks(formData, "kataSandi"),
  });

  // Pesan galat dibuat netral agar penyerang tidak dapat menebak email terdaftar
  if (!hasil.success) {
    catatGagalLogin(kunci);
    catatPeristiwaKeamanan("auth.login.failed", {
      rute: "/auth/login",
      ip,
      account,
      alasan: "validasi-kredensial-gagal",
      status: 401,
    });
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
      catatGagalLogin(kunci);
      catatPeristiwaKeamanan("auth.login.failed", {
        rute: "/auth/login",
        ip,
        account,
        alasan: "kredensial-tidak-cocok",
        status: 401,
      });
      return {
        pesan: "Email atau kata sandi salah.",
        nilai,
      };
    }
    throw error;
  }

  resetBatasLogin(kunci);
  catatPeristiwaKeamanan("auth.login.success", {
    rute: "/auth/login",
    ip,
    account,
    status: 200,
  });
  // redirect() di luar try agar NEXT_REDIRECT tidak tertangkap catch
  redirect("/rules");
}

export async function keluar() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/auth/login");
}
