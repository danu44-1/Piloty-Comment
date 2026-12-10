import { ambilMetadataYoutube } from "@/lib/eksternal/youtube";

/**
 * Server Component: berjalan saat permintaan, tidak di-cache.
 * Mengonsumsi YouTube oEmbed API dari server dan menampilkan kondisi sebagian
 * (role="status") apabila layanan eksternal tidak dapat dihubungi.
 */
export default async function KartuYoutubeOembed() {
  const metadata = await ambilMetadataYoutube();

  if (!metadata) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
      >
        <p className="font-semibold">Metadata video YouTube belum tersedia.</p>
        <p className="mt-1 text-xs text-amber-800">
          Daftar aturan moderasi tetap dapat digunakan seperti biasa.
        </p>
      </div>
    );
  }

  return (
    <section className="soft-shadow flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-100 bg-white p-4 text-sm">
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-red-600">
          Target Video YouTube (Live oEmbed)
        </p>
        <p className="mt-1 font-semibold text-slate-900">{metadata.judul}</p>
        <p className="mt-0.5 text-xs text-slate-500">
          Kanal: <strong>{metadata.kanal}</strong> · ID:{" "}
          <code>{metadata.videoId}</code> · Sumber: {metadata.penyedia}
        </p>
      </div>
      <a
        href={metadata.urlKanal}
        target="_blank"
        rel="noreferrer"
        className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
      >
        Buka Kanal ↗
      </a>
    </section>
  );
}
