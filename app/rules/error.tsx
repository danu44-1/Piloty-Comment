"use client";

import { useEffect } from "react";

export default function GalatAturan({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("galat aturan moderasi", error.digest);
  }, [error]);

  return (
    <main
      className="mx-auto flex min-h-[420px] w-full max-w-[1500px] items-center p-5 sm:p-8"
      role="alert"
    >
      <section className="soft-shadow w-full rounded-2xl border border-red-100 bg-white p-6 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-red-600">
          Moderation Rules
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          Aturan moderasi gagal dimuat
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Periksa koneksi basis data atau layanan Anda, lalu coba lagi.
        </p>
        {error.digest && (
          <p className="mt-2 text-xs text-slate-400">
            Kode referensi: {error.digest}
          </p>
        )}
        <button
          type="button"
          onClick={() => retry()}
          className="mt-4 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700"
        >
          Coba lagi
        </button>
      </section>
    </main>
  );
}
