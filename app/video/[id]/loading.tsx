export default function Loading() {
  return (
    <main className="mx-auto max-w-[1500px] space-y-6 p-5 sm:p-8" aria-busy="true">
      <p className="sr-only">Memuat detail video…</p>
      <div className="aspect-video w-full animate-pulse rounded-2xl bg-slate-200" />
      <div className="h-28 w-full animate-pulse rounded-2xl bg-slate-100" />
    </main>
  );
}
