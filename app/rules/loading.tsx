export default function MemuatAturan() {
  return (
    <main
      className="mx-auto w-full max-w-[1500px] space-y-7 p-5 sm:p-8"
      aria-busy="true"
      aria-live="polite"
    >
      <p role="status" className="sr-only">
        Memuat aturan moderasi…
      </p>

      <div className="space-y-2">
        <div className="h-7 w-56 animate-pulse rounded bg-slate-200" />
        <div className="h-4 w-72 animate-pulse rounded bg-slate-100" />
      </div>

      <div className="h-20 w-full animate-pulse rounded-2xl bg-slate-100" />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <section className="soft-shadow space-y-4 rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
          <div className="h-5 w-40 animate-pulse rounded bg-slate-200" />
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-20 animate-pulse rounded-xl bg-slate-100"
            />
          ))}
        </section>
        <section className="soft-shadow h-64 animate-pulse rounded-2xl border border-slate-100 bg-white p-5 sm:p-6" />
      </div>
    </main>
  );
}
