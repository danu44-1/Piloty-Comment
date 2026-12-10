import { Suspense } from "react";
import { connection } from "next/server";
import { wajibSesi, ambilDaftarSesi } from "@/lib/scheme/session";
import { ambilAkun } from "@/lib/data/account";
import SettingsPage from "@/components/settings/SettingsPage";
import Loading from "@/app/loading";

async function SettingsTerproteksi() {
  await connection();
  const sesi = await wajibSesi();
  const akun = await ambilAkun(sesi.userId);
  const daftarSesi = await ambilDaftarSesi(sesi.userId);

  return <SettingsPage akun={akun} sesiAktif={sesi} daftarSesi={daftarSesi} />;
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <SettingsTerproteksi />
    </Suspense>
  );
}
