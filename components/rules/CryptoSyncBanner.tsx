"use client";

import { useState } from "react";
import Link from "next/link";

export interface SyncSummaryProps {
  channelId: string;
  activeKid: number;
  activeKeyFingerprint: string;
  archivedCount: number;
  lastSyncedAt: string | null;
  isAdmin: boolean;
}

interface ExportedBundleState {
  kid: number;
  ruleCount: number;
  packetBytes: number;
  packetBase64: string;
}

export default function CryptoSyncBanner({
  channelId,
  activeKid,
  activeKeyFingerprint,
  archivedCount,
  lastSyncedAt,
  isAdmin,
}: SyncSummaryProps) {
  const [exported, setExported] = useState<ExportedBundleState | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleExportBundle() {
    setLoading(true);
    setErrorMsg(null);
    setCopied(false);
    try {
      const res = await fetch("/api/v1/crypto/bundles/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.detail ?? "Gagal mengekspor paket kebijakan moderasi.");
        return;
      }
      setExported({
        kid: json.data.kid,
        ruleCount: json.data.ruleCount,
        packetBytes: json.data.packetBytes,
        packetBase64: json.data.packetBase64,
      });
    } catch {
      setErrorMsg("Terjadi gangguan jaringan saat mengekspor paket hibrida.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy() {
    if (!exported) return;
    try {
      await navigator.clipboard.writeText(exported.packetBase64);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Sinkronisasi Kripto Aktif · Ed25519 (kid-{activeKid})
          </span>
          <span className="text-xs text-slate-500">
            <strong>{archivedCount}</strong> arsip rantai terverifikasi
            {lastSyncedAt
              ? ` · terakhir ${new Date(lastSyncedAt).toLocaleString("id-ID")}`
              : " · otomatis mencatat tiap perubahan aturan"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportBundle}
            disabled={loading}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            {loading ? "Menandatangani..." : "Ekspor Paket Hibrida"}
          </button>
          {isAdmin && (
            <Link
              href="/settings#keamanan-kanal"
              className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              Kelola Kunci &amp; Audit di Settings →
            </Link>
          )}
        </div>
      </div>

      <p className="mt-2 font-mono text-[11px] text-slate-400">
        Kanal: {channelId} · Sidik Jari Kunci Publik Aktif: {activeKeyFingerprint}
      </p>

      {errorMsg && (
        <p role="alert" className="mt-2 text-xs font-medium text-red-600">
          {errorMsg}
        </p>
      )}

      {exported && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-700">
              Paket Hibrida Siap Verifikasi (kid-{exported.kid} ·{" "}
              {exported.ruleCount} aturan · {exported.packetBytes} byte)
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              {copied ? "Tersalin ✓" : "Salin Base64"}
            </button>
          </div>
          <textarea
            readOnly
            rows={3}
            value={exported.packetBase64}
            aria-label="Paket Hibrida Base64"
            className="mt-2 w-full rounded-lg border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-600"
          />
        </div>
      )}
    </div>
  );
}
