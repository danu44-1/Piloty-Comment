import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import RulesPage from "@/components/rules/RulesPage";
import KartuYoutubeOembed from "@/components/KartuYoutubeOembed";
import MemuatAturan from "@/app/rules/loading";
import { daftarAturanModerasi } from "@/lib/layanan/rules";
import { wajibSesi } from "@/lib/scheme/session";

export const metadata: Metadata = {
  title: "Moderation Rules | PilotyComment",
  description: "Kelola aturan moderasi komentar dan sinkronisasi metadata YouTube.",
};

async function KontenAturanTerproteksi() {
  await connection();
  await wajibSesi();
  const { rules, diambilPada } = await daftarAturanModerasi();
  const pukul = new Date(diambilPada).toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
  });

  return (
    <div className="mx-auto max-w-[1500px] space-y-6 p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Moderation Rules
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Data aturan diambil pukul <strong>{pukul} WIB</strong> (cache bersama{" "}
            <code>rules</code>)
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
          {rules.length} aturan tersimpan di PostgreSQL
        </span>
      </div>

      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-100 bg-white p-4 text-sm text-slate-500">
            Memuat metadata video YouTube…
          </div>
        }
      >
        <KartuYoutubeOembed />
      </Suspense>

      <RulesPage serverRules={rules} />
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
