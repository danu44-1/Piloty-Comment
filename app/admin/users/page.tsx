import { Suspense } from "react";
import { headers } from "next/headers";
import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { sesiWajib } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { prisma } from "@/lib/db/prisma";
import { catatPeristiwaKeamanan, ekstrakIpKlien } from "@/lib/security-log";
import AdminUsersTable, {
  type BarisPenggunaAdmin,
} from "@/components/admin/AdminUsersTable";
import Loading from "@/app/loading";

export const metadata: Metadata = {
  title: "User & Role Management | PilotyComment",
  description: "Manajemen pengguna dan peran khusus ADMIN.",
};

async function KontenAdminUsers() {
  await connection();
  const p = await sesiWajib();

  if (!boleh(p, "pengguna:lihat")) {
    const hdrs = await headers();
    catatPeristiwaKeamanan("access.forbidden", {
      rute: "/admin/users",
      ip: ekstrakIpKlien(hdrs),
      userId: p.id,
      peran: p.peran,
      alasan: "akses-halaman-admin-tanpa-izin",
      status: 403,
    });
    return (
      <div className="mx-auto max-w-2xl p-8">
        <div className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <p className="text-xs font-bold uppercase tracking-widest text-red-600">
            403 Forbidden
          </p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Akses Ditolak
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Peran Anda (<strong>{p.peran}</strong>) tidak memiliki izin{" "}
            <code>pengguna:lihat</code> untuk mengakses manajemen pengguna.
          </p>
          <Link
            href="/rules"
            className="mt-6 inline-block rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Kembali ke Moderation Rules
          </Link>
        </div>
      </div>
    );
  }

  const rows = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
      _count: { select: { rules: true } },
    },
  });

  const users: BarisPenggunaAdmin[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    role: r.role === "ADMIN" ? "ADMIN" : "MODERATOR",
    jumlahRule: r._count.rules,
    createdAt: r.createdAt.toISOString(),
  }));

  return (
    <div className="mx-auto max-w-[1400px] p-5 sm:p-8">
      <AdminUsersTable users={users} currentAdminId={p.id} />
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <KontenAdminUsers />
    </Suspense>
  );
}
