import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { ambilSesiLengkap } from "@/lib/dal";
import { ambilAkun } from "@/lib/data/account";
import { ambilDaftarSesi } from "@/lib/scheme/session";
import SettingsPage from "@/components/settings/SettingsPage";
import Loading from "@/app/loading";

async function SettingsTerproteksi() {
  await connection();
  const sesi = await ambilSesiLengkap();
  if (!sesi) redirect("/auth/login");

  const [akun, daftarSesi] = await Promise.all([
    ambilAkun(sesi.id),
    ambilDaftarSesi(sesi.id),
  ]);

  return (
    <SettingsPage
      akun={akun}
      sesiAktif={{
        sessionId: sesi.sessionId,
        userId: sesi.id,
        name: sesi.name,
        email: sesi.email,
        peran: sesi.peran,
        kedaluwarsa: sesi.expiresAt,
      }}
      daftarSesi={daftarSesi}
    />
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <SettingsTerproteksi />
    </Suspense>
  );
}
