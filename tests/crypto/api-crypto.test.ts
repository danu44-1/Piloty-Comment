/**
 * Suite Pengujian Integrasi API Kriptografi (/api/v1/crypto/*)
 * Membuktikan bahwa kriptografi kunci publik (Bagian A) dan manajemen kunci + audit (Bagian B)
 * benar-benar terintegrasi ke alur aplikasi web Next.js + PostgreSQL Prisma + RBAC + anti-CSRF.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));

import { ambilSesi } from "@/lib/dal";
import { prisma } from "@/lib/db/prisma";
import type { Pengguna } from "@/lib/otorisasi";
import { buatRule, hapusRule, ubahStatusRule } from "@/app/rules/actions";
import { DEFAULT_CHANNEL_ID, runArchiveAuditFromDb } from "@/lib/crypto/service";
import { GET as getKeys } from "@/app/api/v1/crypto/keys/route";
import { POST as postRotate } from "@/app/api/v1/crypto/keys/rotate/route";
import { POST as postRevoke } from "@/app/api/v1/crypto/keys/revoke/route";
import { POST as postExport } from "@/app/api/v1/crypto/bundles/export/route";
import { POST as postVerify } from "@/app/api/v1/crypto/bundles/verify/route";
import { GET as getAudit } from "@/app/api/v1/crypto/audit/route";
import { A, ADMIN, buatDataUji } from "../data-uji";

const TEST_CHANNEL = "UC_piloty_api_test";

const sebagai = (p: Pengguna | null) =>
  vi.mocked(ambilSesi).mockResolvedValue(p);

async function bersihkanTabelKripto() {
  await prisma.signedRuleBundle.deleteMany({
    where: { channelId: { in: [TEST_CHANNEL, DEFAULT_CHANNEL_ID] } },
  });
  await prisma.cryptoKeyRecord.deleteMany({
    where: { channelId: { in: [TEST_CHANNEL, DEFAULT_CHANNEL_ID] } },
  });
}

beforeEach(async () => {
  await buatDataUji();
  await bersihkanTabelKripto();
});

afterAll(async () => {
  await bersihkanTabelKripto();
});

describe("Integrasi REST API Kriptografi (/api/v1/crypto/*) — Alur Utama, RBAC, & Anti-CSRF", () => {
  it("alur penuh DB: ekspor ModerationRule -> verifikasi & arsip -> rotasi -> audit BERSIH tanpa bocor kunci privat", async () => {
    sebagai(ADMIN);

    // 1. Ekspor paket hibrida dari ModerationRule nyata di PostgreSQL
    const resExport1 = await postExport(
      new Request("http://localhost:3000/api/v1/crypto/bundles/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId: TEST_CHANNEL }),
      }),
    );
    expect(resExport1.status).toBe(201);
    const bodyExport1 = (await resExport1.json()) as {
      data: { kid: number; packetBase64: string; ruleCount: number };
    };
    expect(bodyExport1.data.ruleCount).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(bodyExport1)).not.toContain("privateKey");

    // 2. Verifikasi & arsipkan paket 1 di sisi penerima
    const resVerify1 = await postVerify(
      new Request("http://localhost:3000/api/v1/crypto/bundles/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: TEST_CHANNEL,
          expectedKid: bodyExport1.data.kid,
          packetBase64: bodyExport1.data.packetBase64,
          archive: true,
        }),
      }),
    );
    expect(resVerify1.status).toBe(200);

    // 3. Uji negatif replay via API -> ditolak 422 Problem Details
    const resReplay = await postVerify(
      new Request("http://localhost:3000/api/v1/crypto/bundles/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: TEST_CHANNEL,
          expectedKid: bodyExport1.data.kid,
          packetBase64: bodyExport1.data.packetBase64,
          archive: true,
        }),
      }),
    );
    expect(resReplay.status).toBe(422);
    expect(resReplay.headers.get("Content-Type")).toContain("application/problem+json");

    // 4. Rotasi kunci oleh ADMIN -> kid naik menjadi 2, kid 1 menjadi deactivated
    const resRotate = await postRotate(
      new Request("http://localhost:3000/api/v1/crypto/keys/rotate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId: TEST_CHANNEL }),
      }),
    );
    expect(resRotate.status).toBe(201);
    const bodyRotate = (await resRotate.json()) as { data: { kid: number; status: string } };
    expect(bodyRotate.data.kid).toBe(bodyExport1.data.kid + 1);
    expect(bodyRotate.data.status).toBe("active");

    // 5. GET /keys memastikan kunci privat tidak pernah diekspos
    const resKeys = await getKeys(
      new Request(`http://localhost:3000/api/v1/crypto/keys?channelId=${TEST_CHANNEL}`),
    );
    expect(resKeys.status).toBe(200);
    const keysText = await resKeys.text();
    expect(keysText).not.toContain("privateKey");

    // 6. Audit pasca rotasi: arsip kid 1 (deactivated) tetap SAH -> BERSIH
    const resAudit = await getAudit(
      new Request(`http://localhost:3000/api/v1/crypto/audit?channelId=${TEST_CHANNEL}`),
    );
    expect(resAudit.status).toBe(200);
    const bodyAudit = (await resAudit.json()) as {
      data: { overallStatus: string; validCount: number };
    };
    expect(bodyAudit.data.overallStatus).toBe("BERSIH");
    expect(bodyAudit.data.validCount).toBe(1);

    // 7. Pencabutan kunci kid 1 sejak waktu sebelum diterima -> audit menandai MENCURIGAKAN
    const resRevoke = await postRevoke(
      new Request("http://localhost:3000/api/v1/crypto/keys/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: TEST_CHANNEL,
          kid: bodyExport1.data.kid,
          revokedSince: "2020-01-01T00:00:00.000Z",
        }),
      }),
    );
    expect(resRevoke.status).toBe(200);

    const resAuditAfterRevoke = await getAudit(
      new Request(`http://localhost:3000/api/v1/crypto/audit?channelId=${TEST_CHANNEL}`),
    );
    const bodyAfterRevoke = (await resAuditAfterRevoke.json()) as {
      data: { overallStatus: string; items: Array<{ status: string }> };
    };
    expect(bodyAfterRevoke.data.overallStatus).toBe("ADA_TEMUAN");
    expect(bodyAfterRevoke.data.items[0].status).toBe("MENCURIGAKAN");
  });

  it("menegakkan RBAC (401 tanpa sesi, 403 MODERATOR pada manajemen kunci/audit) dan anti-CSRF Origin (403)", async () => {
    // Tanpa sesi -> 401
    sebagai(null);
    const resUnauth = await getKeys(
      new Request(`http://localhost:3000/api/v1/crypto/keys?channelId=${TEST_CHANNEL}`),
    );
    expect(resUnauth.status).toBe(401);
    expect(resUnauth.headers.get("Content-Type")).toContain("application/problem+json");

    // MODERATOR tidak boleh merotasi kunci atau melihat audit -> 403
    sebagai(A);
    const resModRotate = await postRotate(
      new Request("http://localhost:3000/api/v1/crypto/keys/rotate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId: TEST_CHANNEL }),
      }),
    );
    expect(resModRotate.status).toBe(403);

    const resModAudit = await getAudit(
      new Request(`http://localhost:3000/api/v1/crypto/audit?channelId=${TEST_CHANNEL}`),
    );
    expect(resModAudit.status).toBe(403);

    // CSRF Origin asing pada ADMIN -> 403
    sebagai(ADMIN);
    const resCsrf = await postRotate(
      new Request("http://localhost:3000/api/v1/crypto/keys/rotate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://penyerang.example",
        },
        body: JSON.stringify({ channelId: TEST_CHANNEL }),
      }),
    );
    expect(resCsrf.status).toBe(403);
    expect(resCsrf.headers.get("Content-Type")).toContain("application/problem+json");
  });

  it("mutasi di menu Rules (buatRule -> ubahStatusRule -> hapusRule) otomatis membentuk rantai audit bertanda tangan BERSIH", async () => {
    sebagai(A);

    // 1. Tambah aturan baru lewat Server Action menu Rules
    const fdBuat = new FormData();
    fdBuat.set("code", "auto-sync-rule");
    fdBuat.set("title", "Aturan Sinkronisasi Otomatis");
    fdBuat.set("description", "Memverifikasi sinkronisasi Ed25519 + hibrida di belakang layar.");
    fdBuat.set("category", "spam");
    fdBuat.set("enabled", "true");
    const resBuat = await buatRule({}, fdBuat);
    expect(resBuat.sukses).toBe(true);

    const ruleBaru = await prisma.moderationRule.findUnique({
      where: { code: "auto-sync-rule" },
    });
    expect(ruleBaru).not.toBeNull();

    // 2. Ubah status aturan lewat Server Action menu Rules
    const fdUbah = new FormData();
    fdUbah.set("id", String(ruleBaru!.id));
    fdUbah.set("enabled", "false");
    const resUbah = await ubahStatusRule({}, fdUbah);
    expect(resUbah.sukses).toBe(true);

    // 3. Hapus aturan lewat Server Action menu Rules
    const fdHapus = new FormData();
    fdHapus.set("id", String(ruleBaru!.id));
    const resHapus = await hapusRule({}, fdHapus);
    expect(resHapus.sukses).toBe(true);

    // Pastikan ketiga mutasi otomatis tercatat berantai & terverifikasi BERSIH pada audit
    const report = await runArchiveAuditFromDb(DEFAULT_CHANNEL_ID);
    expect(report.overallStatus).toBe("BERSIH");
    expect(report.totalBundles).toBe(3);
    expect(report.validCount).toBe(3);
  });
});
