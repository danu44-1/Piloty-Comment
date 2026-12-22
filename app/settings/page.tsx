import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { ambilSesiLengkap } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { ambilAkun } from "@/lib/data/account";
import { ambilDaftarSesi } from "@/lib/scheme/session";
import {
  DEFAULT_CHANNEL_ID,
  ensureActiveSigningKey,
  getWorkerPublicInfo,
  listRegistryKeys,
  runArchiveAuditFromDb,
} from "@/lib/crypto/service";
import type { ChannelSecurityInitialData } from "@/components/settings/ChannelSecuritySection";
import SettingsPage from "@/components/settings/SettingsPage";
import Loading from "@/app/loading";

async function SettingsTerproteksi() {
  await connection();
  const sesi = await ambilSesiLengkap();
  if (!sesi) redirect("/auth/login");

  const dapatKelolaKripto =
    boleh(sesi, "crypto:kunci-kelola") && boleh(sesi, "crypto:audit-lihat");

  const [akun, daftarSesi, channelSecurity] = await Promise.all([
    ambilAkun(sesi.id),
    ambilDaftarSesi(sesi.id),
    dapatKelolaKripto
      ? (async (): Promise<ChannelSecurityInitialData> => {
          await ensureActiveSigningKey(DEFAULT_CHANNEL_ID);
          const [keys, audit] = await Promise.all([
            listRegistryKeys(DEFAULT_CHANNEL_ID),
            runArchiveAuditFromDb(DEFAULT_CHANNEL_ID),
          ]);
          return {
            defaultChannelId: DEFAULT_CHANNEL_ID,
            workerPublicKey: getWorkerPublicInfo(),
            keys,
            audit,
          };
        })()
      : Promise.resolve(null),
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
      channelSecurity={channelSecurity}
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
