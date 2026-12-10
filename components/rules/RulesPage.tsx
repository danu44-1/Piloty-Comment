"use client";

import { useState } from "react";
import KeywordManager from "@/components/rules/KeywordManager";
import Switch from "@/components/ui/Switch";
import type { AturanModerasiPublik } from "@/lib/layanan/rules";
import { useModerationContext } from "@/components/moderation/ModerationProvider";

export default function RulesPage({
  serverRules,
}: {
  serverRules?: AturanModerasiPublik[];
}) {
  const { rules: contextRules, toggleRule } = useModerationContext();
  const [localEnabled, setLocalEnabled] = useState<Record<number, boolean>>(() => {
    const initial: Record<number, boolean> = {};
    for (const r of serverRules ?? []) {
      initial[r.id] = r.enabled;
    }
    return initial;
  });

  const hasServerRules = serverRules && serverRules.length > 0;

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.2fr_0.8fr]">
      <section className="soft-shadow rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
        <div className="mb-6">
          <h2 className="font-bold text-slate-900">Protection settings</h2>
          <p className="mt-1 text-sm text-slate-400">
            Enable the rules you want to apply during a scan.
          </p>
        </div>

        {hasServerRules ? (
          <div className="space-y-4">
            {serverRules.map((rule) => {
              const isEnabled = localEnabled[rule.id] ?? rule.enabled;
              return (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-4 rounded-xl border border-slate-100 p-4"
                >
                  <div className="min-w-0">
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
                    </div>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      {rule.description}
                    </p>
                  </div>
                  <Switch
                    enabled={isEnabled}
                    label={rule.title}
                    onChange={() => {
                      setLocalEnabled((prev) => ({
                        ...prev,
                        [rule.id]: !isEnabled,
                      }));
                      if (
                        rule.code === "spam" ||
                        rule.code === "links" ||
                        rule.code === "words" ||
                        rule.code === "review"
                      ) {
                        toggleRule(rule.code);
                      }
                    }}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-4">
            {contextRules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-slate-100 p-4"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    {rule.title}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">
                    {rule.description}
                  </p>
                </div>
                <Switch
                  enabled={rule.enabled}
                  label={rule.title}
                  onChange={() => toggleRule(rule.id)}
                />
              </div>
            ))}
          </div>
        )}
      </section>
      <KeywordManager />
    </div>
  );
}
