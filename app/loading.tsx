export default function Loading() {
  return (
    <main className="mx-auto max-w-[1500px] space-y-6 p-5 sm:p-8" aria-busy="true">
      <p className="sr-only">Memuat halaman…</p>
      <div className="h-8 w-48 animate-pulse rounded bg-slate-200" />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
        <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
      </div>
    </main>
  );
}
