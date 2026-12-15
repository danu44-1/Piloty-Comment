"use server";

import { z } from "zod";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isAPIError } from "better-auth/api";
import { auth } from "@/lib/auth";
import { ambilSesiLengkap } from "@/lib/dal";
import {
  ubahEmailAkun,
  hapusAkun,
  verifikasiKataSandiId,
} from "@/lib/data/account";
import {
  skemaUbahEmail,
  skemaUbahKataSandi,
  skemaHapusAkun,
} from "@/lib/scheme/account";
import {
  perpanjangSesiMilik,
  hapusSesiById,
} from "@/lib/scheme/session";
import type { StatusForm } from "@/lib/status-form";

function nilaiTeks(formData: FormData, nama: string) {
  const nilai = formData.get(nama);
  return typeof nilai === "string" ? nilai : "";
}

/** Update: Memperbarui alamat email akun pengguna sendiri */
export async function perbaruiEmail(
  _sebelumnya: StatusForm,
  formData: FormData,
): Promise<StatusForm> {
  const sesi = await ambilSesiLengkap();
  if (!sesi) {
    return { sukses: false, pesan: "Silakan masuk terlebih dahulu." };
  }

  const emailBaru = nilaiTeks(formData, "emailBaru");
  const kataSandiSaatIni = nilaiTeks(formData, "kataSandiSaatIni");

  const hasil = skemaUbahEmail.safeParse({
    emailBaru,
    kataSandiSaatIni,
  });

  const nilai = { emailBaru };

  if (!hasil.success) {
    return {
      sukses: false,
      galat: z.flattenError(hasil.error).fieldErrors,
      nilai,
    };
  }

  const sandiCocok = await verifikasiKataSandiId(
    sesi.id,
    hasil.data.kataSandiSaatIni,
  );
  if (!sandiCocok) {
    return {
      sukses: false,
      galat: {
        kataSandiSaatIni: ["Kata sandi saat ini tidak valid."],
      },
      nilai,
    };
  }

  if (hasil.data.emailBaru.toLowerCase() === sesi.email.toLowerCase()) {
    return {
      sukses: false,
      galat: {
        emailBaru: ["Email baru sama dengan email saat ini."],
      },
      nilai,
    };
  }

  const akunTerbarui = await ubahEmailAkun(sesi.id, hasil.data.emailBaru);
  if (!akunTerbarui) {
    return {
      sukses: false,
      galat: {
        emailBaru: ["Email tersebut sudah terdaftar pada akun lain."],
      },
      nilai,
    };
  }

  revalidatePath("/settings");
  revalidatePath("/");
  return {
    sukses: true,
    pesan: "Alamat email berhasil diperbarui.",
    nilai: { emailBaru: "" },
  };
}

/** Update: Memperbarui kata sandi melalui Better Auth (scrypt bawaan) */
export async function perbaruiKataSandi(
  _sebelumnya: StatusForm,
  formData: FormData,
): Promise<StatusForm> {
  const sesi = await ambilSesiLengkap();
  if (!sesi) {
    return { sukses: false, pesan: "Silakan masuk terlebih dahulu." };
  }

  const kataSandiLama = nilaiTeks(formData, "kataSandiLama");
  const kataSandiBaru = nilaiTeks(formData, "kataSandiBaru");
  const konfirmasiKataSandiBaru = nilaiTeks(formData, "konfirmasiKataSandiBaru");

  const hasil = skemaUbahKataSandi.safeParse({
    kataSandiLama,
    kataSandiBaru,
    konfirmasiKataSandiBaru,
  });

  if (!hasil.success) {
    return {
      sukses: false,
      galat: z.flattenError(hasil.error).fieldErrors,
    };
  }

  try {
    await auth.api.changePassword({
      headers: await headers(),
      body: {
        currentPassword: hasil.data.kataSandiLama,
        newPassword: hasil.data.kataSandiBaru,
        revokeOtherSessions: false,
      },
    });
  } catch (error) {
    if (isAPIError(error)) {
      return {
        sukses: false,
        galat: {
          kataSandiLama: ["Kata sandi saat ini tidak cocok."],
        },
      };
    }
    throw error;
  }

  revalidatePath("/settings");
  return {
    sukses: true,
    pesan: "Kata sandi berhasil diperbarui melalui Better Auth (scrypt).",
  };
}

/** Update: Perpanjang masa aktif sesi saat ini di database */
export async function perpanjangSesiAction(): Promise<StatusForm> {
  const sesi = await ambilSesiLengkap();
  if (!sesi) {
    return { sukses: false, pesan: "Silakan masuk terlebih dahulu." };
  }

  const berhasil = await perpanjangSesiMilik(sesi.sessionId, sesi.id, 7);

  if (!berhasil) {
    return {
      sukses: false,
      pesan: "Gagal memperpanjang masa aktif sesi.",
    };
  }

  revalidatePath("/settings");
  revalidatePath("/");
  return {
    sukses: true,
    pesan: "Masa aktif sesi berhasil diperpanjang 7 hari ke depan.",
  };
}

/** Delete: Mengakhiri sesi tertentu milik pengguna sendiri (anti-IDOR) */
export async function akhiriSesiTertentuAction(
  formData: FormData,
): Promise<void> {
  const sesi = await ambilSesiLengkap();
  if (!sesi) {
    redirect("/auth/login");
  }

  const sessionId = nilaiTeks(formData, "sessionId").trim();
  if (!sessionId) return;

  if (sesi.sessionId === sessionId) {
    await auth.api.signOut({ headers: await headers() });
    redirect("/auth/login");
  }

  await hapusSesiById(sessionId, sesi.id);
  revalidatePath("/settings");
}

/** Delete: Menghapus akun sendiri beserta seluruh sesi terkait secara atomik */
export async function hapusAkunPengguna(
  _sebelumnya: StatusForm,
  formData: FormData,
): Promise<StatusForm> {
  const sesi = await ambilSesiLengkap();
  if (!sesi) {
    return { sukses: false, pesan: "Silakan masuk terlebih dahulu." };
  }

  const kataSandiKonfirmasi = nilaiTeks(formData, "kataSandiKonfirmasi");
  const teksKonfirmasi = nilaiTeks(formData, "teksKonfirmasi");

  const hasil = skemaHapusAkun.safeParse({
    kataSandiKonfirmasi,
    teksKonfirmasi,
  });

  if (!hasil.success) {
    return {
      sukses: false,
      galat: z.flattenError(hasil.error).fieldErrors,
    };
  }

  const sandiCocok = await verifikasiKataSandiId(
    sesi.id,
    hasil.data.kataSandiKonfirmasi,
  );
  if (!sandiCocok) {
    return {
      sukses: false,
      galat: {
        kataSandiKonfirmasi: ["Kata sandi konfirmasi salah."],
      },
    };
  }

  await auth.api.signOut({ headers: await headers() });
  await hapusAkun(sesi.id);

  redirect("/auth/signup?dihapus=1");
}
