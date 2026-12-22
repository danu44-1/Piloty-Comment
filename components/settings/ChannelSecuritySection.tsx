"use client";

import { useState } from "react";
import type { AuditReport } from "@/lib/crypto/bundle-flow";

export interface PublicKeyRow {
  channelId: string;
  kid: number;
  algorithm: string;
  publicKeyHex: string;
  fingerprint: string;
  status: "active" | "deactivated" | "compromised";
  revokedSince: string | null;
  createdAt: string;
}

export interface ChannelSecurityInitialData {
  defaultChannelId: string;
  workerPublicKey: {
    algorithm: string;
    publicKeyHex: string;
    fingerprint: string;
  };
  keys: PublicKeyRow[];
  audit: AuditReport;
}

export default function ChannelSecuritySection({
  initialData,
}: {
  initialData: ChannelSecurityInitialData;
}) {
  const [keys, setKeys] = useState<PublicKeyRow[]>(initialData.keys);
  const [audit, setAudit] = useState<AuditReport>(initialData.audit);
  const [expectedKid, setExpectedKid] = useState<string>(() => {
    const active = initialData.keys.find((k) => k.status === "active");
    return String(active?.kid ?? 1);
  });
  const [packetBase64, setPacketBase64] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const channelId = initialData.defaultChannelId;

  async function refreshState() {
    const [resKeys, resAudit] = await Promise.all([
      fetch(`/api/v1/crypto/keys?channelId=${encodeURIComponent(channelId)}`),
      fetch(`/api/v1/crypto/audit?channelId=${encodeURIComponent(channelId)}`),
    ]);
    if (resKeys.ok) {
      const json = (await resKeys.json()) as { data: { keys: PublicKeyRow[] } };
      setKeys(json.data.keys);
      const active = json.data.keys.find((k) => k.status === "active");
      if (active) setExpectedKid(String(active.kid));
    }
    if (resAudit.ok) {
      const json = (await resAudit.json()) as { data: AuditReport };
      setAudit(json.data);
    }
  }

  async function handleRotate() {
    setBusy("rotate");
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/crypto/keys/rotate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId }),
      });
      const body = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: body.detail ?? "Rotasi kunci gagal." });
        return;
      }
      setFeedback({
        type: "success",
        text: `Rotasi berhasil: kid-${body.data.kid} aktif. Kunci lama berubah menjadi deactivated dan tetap valid untuk audit arsip historis.`,
      });
      await refreshState();
    } finally {
      setBusy(null);
    }
  }

  async function handleRevoke(kid: number) {
    setBusy(`revoke-${kid}`);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/crypto/keys/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId,
          kid,
          revokedSince: new Date(Date.now() - 60_000).toISOString(),
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: body.detail ?? "Pencabutan kunci gagal." });
        return;
      }
      setFeedback({
        type: "success",
        text: `Kunci kid-${kid} dicabut (compromised sejak ${body.data.revokedSince}). Arsip pada/setelah waktu tersebut ditandai MENCURIGAKAN.`,
      });
      await refreshState();
    } finally {
      setBusy(null);
    }
  }

  async function handleVerifyExternal(e: React.FormEvent) {
    e.preventDefault();
    setBusy("verify");
    setFeedback(null);
    try {
      const kidNum = Number.parseInt(expectedKid, 10);
      const res = await fetch("/api/v1/crypto/bundles/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId,
          expectedKid: Number.isNaN(kidNum) ? 0 : kidNum,
          packetBase64: packetBase64.trim(),
          archive: true,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: `DITOLAK (fail-closed): ${body.detail ?? "Verifikasi gagal."}`,
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `DITERIMA & diarsipkan (ID #${body.data.archivedId}, ${body.data.ruleCount} aturan, kid-${body.data.kid}).`,
      });
      setPacketBase64("");
      await refreshState();
    } finally {
      setBusy(null);
    }
  }

  const badgeStatusKey = (status: PublicKeyRow["status"]) => {
    if (status === "active")
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (status === "deactivated")
      return "bg-slate-100 text-slate-600 border-slate-200";
    return "bg-red-50 text-red-700 border-red-200";
  };

  const badgeAudit = (status: string) => {
    if (status === "SAH")
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (status === "MENCURIGAKAN")
      return "bg-amber-50 text-amber-700 border-amber-200";
    return "bg-red-50 text-red-700 border-red-200";
  };

  return (
    <section
      id="keamanan-kanal"
      className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-red-600">
            Khusus ADMIN · Kriptografi Kanal &amp; Audit (v0.3-Crypto)
          </p>
          <h3 className="mt-1 text-lg font-bold text-slate-900">
            Keamanan Kanal: Manajemen Kunci Berversi &amp; Audit Moderasi
          </h3>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Mengelola siklus hidup kunci penandatanganan <strong>Ed25519</strong>{" "}
            (NIST SP 800-57) dan mengaudit arsip sinkronisasi aturan dari menu{" "}
            <strong>Rules</strong> yang dilindungi enkripsi hibrida{" "}
            <strong>X25519 + HKDF-SHA256 + AES-256-GCM</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
            <p className="font-semibold text-slate-700">
              Worker X25519 ({initialData.workerPublicKey.algorithm})
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
              {initialData.workerPublicKey.fingerprint}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRotate}
            disabled={busy !== null}
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {busy === "rotate" ? "Merotasi Kunci..." : "Rotasi Kunci (kid baru)"}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 1. Registri Kunci Publik Berversi */}
      <div>
        <h4 className="text-sm font-bold text-slate-800">
          1. Registri Kunci Publik Berversi (Kanal {channelId})
        </h4>
        <p className="mt-0.5 text-xs text-slate-500">
          Hanya kunci publik yang disimpan di PostgreSQL; kunci privat dimuat dari
          variabel lingkungan/secret di luar repositori dan dimusnahkan saat rotasi/pencabutan.
        </p>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">KID</th>
                <th className="py-2 pr-3">Algoritma</th>
                <th className="py-2 pr-3">Sidik Jari (SHA-256)</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Dicabut Sejak</th>
                <th className="py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {keys.map((k) => (
                <tr key={`${k.channelId}-${k.kid}`}>
                  <td className="py-2.5 pr-3 font-mono font-semibold text-slate-800">
                    kid-{k.kid}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">{k.algorithm}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-600">
                    {k.fingerprint}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeStatusKey(k.status)}`}
                    >
                      {k.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500">
                    {k.revokedSince ?? "—"}
                  </td>
                  <td className="py-2.5 text-right">
                    {k.status !== "compromised" ? (
                      <button
                        type="button"
                        onClick={() => handleRevoke(k.kid)}
                        disabled={busy !== null}
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        Cabut (Compromised)
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">Dicabut</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Verifikasi Paket Kebijakan Eksternal */}
      <form
        onSubmit={handleVerifyExternal}
        className="rounded-xl border border-slate-200 bg-slate-50 p-4"
      >
        <h4 className="text-sm font-bold text-slate-800">
          2. Verifikasi Paket Kebijakan Eksternal (Sisi Penerima)
        </h4>
        <p className="mt-0.5 text-xs text-slate-500">
          Tempel paket hibrida Base64 hasil ekspor dari menu <strong>Rules</strong> untuk
          membuka enkripsi X25519/AES-GCM, memeriksa anti-replay, dan memverifikasi tanda
          tangan Ed25519 (gagal tertutup bila 1 bit diubah atau paket diulang).
        </p>

        <div className="mt-3 grid gap-3 sm:grid-cols-[120px_1fr]">
          <div>
            <label
              htmlFor="verify-expected-kid"
              className="block text-[11px] font-semibold text-slate-700"
            >
              Expected KID
            </label>
            <input
              id="verify-expected-kid"
              type="number"
              min={1}
              required
              value={expectedKid}
              onChange={(e) => setExpectedKid(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div>
            <label
              htmlFor="verify-packet-base64"
              className="block text-[11px] font-semibold text-slate-700"
            >
              Paket Hibrida (Base64)
            </label>
            <textarea
              id="verify-packet-base64"
              rows={2}
              required
              placeholder="Tempel payload Base64 dari tombol Ekspor Paket Hibrida di menu Rules..."
              value={packetBase64}
              onChange={(e) => setPacketBase64(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] text-slate-900"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy !== null || packetBase64.trim().length === 0}
          className="mt-3 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
        >
          {busy === "verify" ? "Memverifikasi..." : "Verifikasi & Arsipkan"}
        </button>
      </form>

      {/* 3. Laporan Audit Arsip Tahan Manipulasi */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-800">
              3. Laporan Audit Arsip Moderasi Tahan Manipulasi
            </h4>
            <p className="mt-0.5 text-xs text-slate-500">
              Total arsip: <strong>{audit.totalBundles}</strong> · Sah:{" "}
              <strong>{audit.validCount}</strong> · Temuan:{" "}
              <strong>{audit.findingsCount}</strong>
            </p>
          </div>
          <span
            className={`rounded-full border px-3 py-1 text-xs font-bold ${
              audit.overallStatus === "BERSIH"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {audit.overallStatus}
          </span>
        </div>

        {audit.items.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">
            Belum ada arsip sinkronisasi. Tambah, ubah, atau hapus aturan pada menu{" "}
            <strong>Rules</strong> untuk mencatat entri rantai pertama secara otomatis.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">KID</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Diterima (Jam Server)</th>
                  <th className="py-2">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {audit.items.map((item, idx) => (
                  <tr key={`${item.sequence}-${item.status}-${idx}`}>
                    <td className="py-2 pr-3 font-mono text-slate-600">
                      #{item.sequence}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-700">
                      kid-{item.kid}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeAudit(item.status)}`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-500">
                      {item.receivedAt}
                    </td>
                    <td className="py-2 text-slate-600">{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
