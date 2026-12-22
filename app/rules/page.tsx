import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import RulesPage from "@/components/rules/RulesPage";
import CryptoSyncBanner from "@/components/rules/CryptoSyncBanner";
import KartuYoutubeOembed from "@/components/KartuYoutubeOembed";
import MemuatAturan from "@/app/rules/loading";
import { daftarAturanModerasi, daftarRuleMilik } from "@/lib/layanan/rules";
import { getChannelSyncSummary } from "@/lib/crypto/service";
import { sesiWajib } from "@/lib/dal";

export const metadata: Metadata = {
  title: "Moderation Rules | PilotyComment",
  description: "Kelola aturan moderasi komentar sesuai kepemilikan akun dan peran.",
};

async function KontenAturanTerproteksi() {
  await connection();
  const pengguna = await sesiWajib();
  const [rulesMilik, katalogBawaan, syncSummary] = await Promise.all([
    daftarRuleMilik(pengguna),
    pengguna.peran === "ADMIN"
      ? Promise.resolve({ rules: [], diambilPada: new Date().toISOString() })
      : daftarAturanModerasi(),
    getChannelSyncSummary(),
  ]);

  return (
    <div className="mx-auto max-w-[1500px] space-y-6 p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Moderation Rules
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Masuk sebagai <strong>{pengguna.email ?? pengguna.id}</strong> (peran:{" "}
            <span className="font-semibold text-red-600">{pengguna.peran}</span>)
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
          {rulesMilik.length} aturan dalam cakupan Anda
        </span>
      </div>

      <CryptoSyncBanner
        channelId={syncSummary.channelId}
        activeKid={syncSummary.activeKid}
        activeKeyFingerprint={syncSummary.activeKeyFingerprint}
        archivedCount={syncSummary.archivedCount}
        lastSyncedAt={syncSummary.lastSyncedAt}
        isAdmin={pengguna.peran === "ADMIN"}
      />

      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-100 bg-white p-4 text-sm text-slate-500">
            Memuat metadata video YouTube…
          </div>
        }
      >
        <KartuYoutubeOembed />
      </Suspense>

      <RulesPage
        serverRules={rulesMilik}
        templateRules={katalogBawaan.rules}
      />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<MemuatAturan />}>
      <KontenAturanTerproteksi />
    </Suspense>
  );
}
