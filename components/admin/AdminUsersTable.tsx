"use client";

import { useActionState, useState } from "react";
import { ubahPeran, type StatusUbahPeran } from "@/app/admin/users/actions";
import type { Peran } from "@/lib/otorisasi";

export type BarisPenggunaAdmin = {
  id: string;
  name: string;
  email: string;
  role: Peran;
  jumlahRule: number;
  createdAt: string;
};

const awal: StatusUbahPeran = {};

function FormPeranBaris({
  user,
  adalahDiriSendiri,
}: {
  user: BarisPenggunaAdmin;
  adalahDiriSendiri: boolean;
}) {
  const [status, aksi, pending] = useActionState(ubahPeran, awal);

  if (adalahDiriSendiri) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-400">
        <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-500">
          {user.role}
        </span>
        <span>Akun aktif (terkunci)</span>
      </div>
    );
  }

  return (
    <form action={aksi} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={user.id} />
      <select
        name="role"
        defaultValue={user.role}
        aria-label={`Peran untuk ${user.email}`}
        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
      >
        <option value="MODERATOR">MODERATOR</option>
        <option value="ADMIN">ADMIN</option>
      </select>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
      >
        {pending ? "Menyimpan..." : "Update"}
      </button>
      {status.pesan && (
        <span
          aria-live="polite"
          className={`text-xs ${status.sukses ? "text-emerald-600" : "text-red-600"}`}
        >
          {status.pesan}
        </span>
      )}
    </form>
  );
}

export default function AdminUsersTable({
  users,
  currentAdminId,
}: {
  users: BarisPenggunaAdmin[];
  currentAdminId: string;
}) {
  const [query, setQuery] = useState("");
  const [filterRole, setFilterRole] = useState<"ALL" | Peran>("ALL");

  const filtered = users.filter((u) => {
    const matchRole = filterRole === "ALL" || u.role === filterRole;
    const q = query.trim().toLowerCase();
    const matchQuery =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q);
    return matchRole && matchQuery;
  });

  const totalAdmin = users.filter((u) => u.role === "ADMIN").length;
  const totalMod = users.length - totalAdmin;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-red-100 bg-red-50/70 px-5 py-3.5 text-xs text-slate-700">
        <strong className="text-red-700">Area Khusus ADMIN</strong> — Dilindungi
        RBAC (<code>pengguna:lihat</code>, <code>pengguna:ubah-peran</code>).
        Permintaan tanpa sesi ditolak <code>401</code> dan peran non-admin ditolak{" "}
        <code>403 Forbidden</code>.
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Pengguna</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{users.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Moderator</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{totalMod}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Administrator</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{totalAdmin}</p>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama atau email..."
            className="w-full max-w-xs rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-800 outline-none focus:border-red-400"
          />
          <div className="flex items-center gap-1.5">
            {(["ALL", "ADMIN", "MODERATOR"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setFilterRole(r)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  filterRole === r
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {r === "ALL" ? "Semua" : r}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-400">
                <th className="pb-3 font-semibold">PENGGUNA</th>
                <th className="pb-3 font-semibold">PERAN</th>
                <th className="pb-3 font-semibold">ATURAN MILIK</th>
                <th className="pb-3 font-semibold">TERDAFTAR</th>
                <th className="pb-3 font-semibold">AKSI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td className="py-3.5 pr-4">
                    <p className="font-semibold text-slate-800">{u.name}</p>
                    <p className="text-slate-400">{u.email}</p>
                  </td>
                  <td className="py-3.5 pr-4">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        u.role === "ADMIN"
                          ? "bg-red-50 text-red-700 border border-red-100"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className="py-3.5 pr-4 text-slate-600">
                    {u.jumlahRule} aturan
                  </td>
                  <td className="py-3.5 pr-4 text-slate-500">
                    {new Date(u.createdAt).toLocaleDateString("id-ID", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </td>
                  <td className="py-3.5">
                    <FormPeranBaris
                      user={u}
                      adalahDiriSendiri={u.id === currentAdminId}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
