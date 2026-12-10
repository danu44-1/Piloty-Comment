export default function Loading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f8f9fc] px-5 py-10" aria-busy="true">
      <p className="sr-only">Memuat halaman masuk…</p>
      <div className="h-96 w-full max-w-md animate-pulse rounded-3xl bg-white shadow-xl shadow-slate-200/60" />
    </main>
  );
}
