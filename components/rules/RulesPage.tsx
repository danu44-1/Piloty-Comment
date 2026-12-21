"use client";

import { useState, useTransition } from "react";
import KeywordManager from "@/components/rules/KeywordManager";
import FormTambahRule from "@/components/rules/FormTambahRule";
import FormHapusRule from "@/components/rules/FormHapusRule";
import Switch from "@/components/ui/Switch";
import type { AturanModerasiPublik } from "@/lib/layanan/rules";
import { ubahStatusRule } from "@/app/rules/actions";
import { useModerationContext } from "@/components/moderation/ModerationProvider";

export default function RulesPage({
  serverRules,
  templateRules = [],
}: {
  serverRules: AturanModerasiPublik[];
  templateRules?: AturanModerasiPublik[];
}) {
  const { toggleRule } = useModerationContext();
  const [isPending, startTransition] = useTransition();
  const [pesanToggle, setPesanToggle] = useState<string | null>(null);
  const [localEnabled, setLocalEnabled] = useState<Record<number, boolean>>(() => {
    const initial: Record<number, boolean> = {};
    for (const r of serverRules) {
      initial[r.id] = r.enabled;
    }
    return initial;
  });

  function handleToggle(rule: AturanModerasiPublik) {
    const nextEnabled = !(localEnabled[rule.id] ?? rule.enabled);
    setLocalEnabled((prev) => ({ ...prev, [rule.id]: nextEnabled }));
    setPesanToggle(null);

    if (
      rule.code === "spam" ||
      rule.code === "links" ||
      rule.code === "words" ||
      rule.code === "review"
    ) {
      toggleRule(rule.code);
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", String(rule.id));
      fd.set("enabled", String(nextEnabled));
      const res = await ubahStatusRule({}, fd);
      if (!res.sukses && res.pesan) {
        setLocalEnabled((prev) => ({ ...prev, [rule.id]: !nextEnabled }));
        setPesanToggle(res.pesan);
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          <FormTambahRule />

          <section className="soft-shadow rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-slate-900">Aturan Moderasi Anda</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Hanya menampilkan aturan dalam cakupan akun Anda (ADMIN melihat seluruh aturan).
                </p>
              </div>
              {pesanToggle && (
                <span className="text-xs font-medium text-red-600">
                  {pesanToggle}
                </span>
              )}
            </div>

            {serverRules.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-400">
                Belum ada aturan dalam cakupan Anda. Gunakan formulir di atas untuk membuat aturan pertama.
              </p>
            ) : (
              <div className="space-y-4">
                {serverRules.map((rule) => {
                  const isEnabled = localEnabled[rule.id] ?? rule.enabled;
                  return (
                    <div
                      key={rule.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-100 p-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-800">
                            {rule.title}
                          </p>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                            {rule.category}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            #{rule.id} · {rule.code}
                          </span>
                          {rule.pemilikId === null && (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                              Bawaan Sistem
                            </span>
                          )}
                        </div>
                        {/* AMAN: React meng-escape teks; baris baru diatur oleh CSS */}
                        <p className="mt-1 whitespace-pre-line text-xs leading-5 text-slate-500">
                          {rule.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Switch
                          enabled={isEnabled}
                          label={rule.title}
                          onChange={() => {
                            if (!isPending) handleToggle(rule);
                          }}
                        />
                        <FormHapusRule id={rule.id} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {templateRules.length > 0 && (
            <section className="soft-shadow rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
              <div className="mb-4">
                <h2 className="font-bold text-slate-900">
                  Template Aturan Bawaan (Read-Only)
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Aturan standar sistem (non-PII, di-cache bersama). Hanya ADMIN yang dapat mengubah atau menghapusnya.
                </p>
              </div>
              <div className="space-y-2">
                {templateRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-700">
                        {rule.title}
                      </span>{" "}
                      <span className="text-slate-400">({rule.code})</span>
                      <p className="mt-0.5 text-slate-500">{rule.description}</p>
                    </div>
                    <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 font-medium text-slate-600">
                      {rule.category}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <KeywordManager />
      </div>
    </div>
  );
}
