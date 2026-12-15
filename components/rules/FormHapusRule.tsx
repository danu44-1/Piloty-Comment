"use client";

import { useActionState } from "react";
import { hapusRule, type StatusAksiRule } from "@/app/rules/actions";

const awal: StatusAksiRule = {};

export default function FormHapusRule({ id }: { id: number }) {
  const [status, aksi, pending] = useActionState(hapusRule, awal);

  return (
    <form action={aksi} className="flex items-center gap-2">
      {/* Nilai id dapat diubah pengguna di DevTools; server tetap memeriksa kepemilikan di kueri */}
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-60"
      >
        {pending ? "Menghapus..." : "Hapus"}
      </button>
      {status.pesan && (
        <span aria-live="polite" className="text-xs text-slate-500">
          {status.pesan}
        </span>
      )}
    </form>
  );
}
