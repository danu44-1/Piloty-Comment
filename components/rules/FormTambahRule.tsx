"use client";

import { useActionState } from "react";
import { buatRule, type StatusAksiRule } from "@/app/rules/actions";
import { KATEGORI_ATURAN } from "@/lib/scheme/api-rule";

const awal: StatusAksiRule = {};
const kelasInput =
  "mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-red-400 focus:ring-4 focus:ring-red-100";

export default function FormTambahRule() {
  const [status, aksi, pending] = useActionState(buatRule, awal);

  return (
    <form
      action={aksi}
      className="soft-shadow rounded-2xl border border-slate-100 bg-white p-5 sm:p-6 space-y-4"
    >
      <div>
        <h2 className="font-bold text-slate-900">Tambah Aturan Moderasi</h2>
        <p className="mt-1 text-xs text-slate-400">
          Aturan baru otomatis terikat ke akun Anda (pemilik diambil dari sesi server).
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="rule-code"
            className="block text-xs font-semibold text-slate-700"
          >
            Kode Aturan (slug)
          </label>
          <input
            id="rule-code"
            name="code"
            type="text"
            required
            placeholder="misal: anti-judol-a"
            pattern="[a-z0-9-]{2,50}"
            className={kelasInput}
          />
        </div>

        <div>
          <label
            htmlFor="rule-category"
            className="block text-xs font-semibold text-slate-700"
          >
            Kategori
          </label>
          <select
            id="rule-category"
            name="category"
            defaultValue="custom"
            className={kelasInput}
          >
            {KATEGORI_ATURAN.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label
          htmlFor="rule-title"
          className="block text-xs font-semibold text-slate-700"
        >
          Judul Aturan
        </label>
        <input
          id="rule-title"
          name="title"
          type="text"
          required
          placeholder="Blokir promosi tautan scam"
          className={kelasInput}
        />
      </div>

      <div>
        <label
          htmlFor="rule-description"
          className="block text-xs font-semibold text-slate-700"
        >
          Deskripsi
        </label>
        <textarea
          id="rule-description"
          name="description"
          required
          rows={2}
          placeholder="Menyaring komentar dengan pola promosi judi online atau phishing."
          className={kelasInput}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-red-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-60"
        >
          {pending ? "Menyimpan..." : "+ Tambah Aturan"}
        </button>

        {status.pesan && (
          <p
            aria-live="polite"
            className={`text-xs font-medium ${
              status.sukses ? "text-emerald-600" : "text-red-600"
            }`}
          >
            {status.pesan}
          </p>
        )}
      </div>
    </form>
  );
}
