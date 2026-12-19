import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));

import { ambilSesi } from "@/lib/dal";
import { POST as POST_RULES } from "@/app/api/v1/rules/route";
import {
  DELETE as DELETE_RULE,
  PATCH as PATCH_RULE,
} from "@/app/api/v1/rules/[id]/route";
import { POST as POST_USERS } from "@/app/api/v1/users/route";
import {
  DELETE as DELETE_USER,
  PATCH as PATCH_USER,
} from "@/app/api/v1/users/[id]/route";
import { GET as GET_USER_SESSIONS } from "@/app/api/v1/users/[id]/sessions/route";
import { prisma } from "@/lib/db/prisma";
import type { Pengguna } from "@/lib/otorisasi";
import { A, ADMIN, buatDataUji } from "../data-uji";

const sebagai = (p: Pengguna | null) =>
  vi.mocked(ambilSesi).mockResolvedValue(p);

let ruleId = "";

beforeEach(async () => {
  ruleId = String((await buatDataUji()).id);
  sebagai(ADMIN);
});

describe("Proteksi CSRF berbasis Origin & Sec-Fetch-Site (OWASP A01:2025)", () => {
  it("menolak POST /api/v1/rules dari Origin lintas situs dengan 403 Problem Details", async () => {
    const res = await POST_RULES(
      new Request("http://localhost:3000/api/v1/rules", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "localhost:3000",
          Origin: "https://jahat.example",
        },
        body: JSON.stringify({
          code: "csrf-test",
          title: "CSRF Test",
          description: "Seharusnya ditolak",
          category: "custom",
        }),
      }),
    );

    expect(res.status).toBe(403);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
    const body = await res.json();
    expect(body.type).toContain("csrf-origin-mismatch");
  });

  it("menolak PATCH dan DELETE /api/v1/rules/{id} dengan Sec-Fetch-Site: cross-site", async () => {
    const ctx = { params: Promise.resolve({ id: ruleId }) };

    const resPatch = await PATCH_RULE(
      new Request(`http://localhost:3000/api/v1/rules/${ruleId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Sec-Fetch-Site": "cross-site",
        },
        body: JSON.stringify({ enabled: false }),
      }),
      ctx,
    );
    expect(resPatch.status).toBe(403);

    const resDelete = await DELETE_RULE(
      new Request(`http://localhost:3000/api/v1/rules/${ruleId}`, {
        method: "DELETE",
        headers: { Origin: "null" },
      }),
      ctx,
    );
    expect(resDelete.status).toBe(403);
  });

  it("menolak mutasi /api/v1/users dari Origin asing meski sesi ADMIN sah", async () => {
    const headers = {
      "Content-Type": "application/json",
      Host: "localhost:3000",
      Origin: "https://penyerang.example",
    };

    const resPost = await POST_USERS(
      new Request("http://localhost:3000/api/v1/users", {
        method: "POST",
        headers,
        body: JSON.stringify({
          email: "csrf@piloty.test",
          kataSandi: "PasswordKuat123!",
        }),
      }),
    );
    expect(resPost.status).toBe(403);

    const resPatch = await PATCH_USER(
      new Request(`http://localhost:3000/api/v1/users/${A.id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ name: "Hijacked" }),
      }),
      { params: Promise.resolve({ id: A.id }) },
    );
    expect(resPatch.status).toBe(403);

    const resDel = await DELETE_USER(
      new Request(`http://localhost:3000/api/v1/users/${A.id}`, {
        method: "DELETE",
        headers,
      }),
      { params: Promise.resolve({ id: A.id }) },
    );
    expect(resDel.status).toBe(403);
  });

  it("mengizinkan POST /api/v1/rules dari Origin same-origin yang cocok dengan Host", async () => {
    const res = await POST_RULES(
      new Request("http://localhost:3000/api/v1/rules", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "localhost:3000",
          Origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          code: "same-origin-rule",
          title: "Same Origin Rule",
          description: "Permintaan same-origin yang sah.",
          category: "custom",
        }),
      }),
    );
    expect(res.status).toBe(201);
  });
});

describe("Otorisasi GET /api/v1/users/{id}/sessions & Anti Mass-Assignment", () => {
  it.each<[string, Pengguna | null, number]>([
    ["tanpa sesi", null, 401],
    ["MODERATOR", A, 403],
    ["ADMIN", ADMIN, 200],
  ])("GET /api/v1/users/{id}/sessions oleh %s -> %d", async (_nama, p, status) => {
    await prisma.session.create({
      data: {
        id: "sesi-uji-otorisasi",
        token: "token-rahasia-xyz",
        userId: A.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    sebagai(p);
    const res = await GET_USER_SESSIONS(
      new Request(`http://localhost/api/v1/users/${A.id}/sessions`),
      { params: Promise.resolve({ id: A.id }) },
    );

    expect(res.status).toBe(status);
    if (status === 200) {
      const json = await res.json();
      expect(json.data).toHaveLength(1);
      expect(json.data[0]).not.toHaveProperty("token");
    } else {
      expect(res.headers.get("Content-Type")).toContain("application/problem+json");
    }
  });

  it("menolak field role=ADMIN pada POST /api/v1/users (422 strict)", async () => {
    const res = await POST_USERS(
      new Request("http://localhost/api/v1/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "eskalasi@piloty.test",
          kataSandi: "PasswordKuat123!",
          role: "ADMIN",
        }),
      }),
    );
    expect(res.status).toBe(422);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });

  it("menolak field pemilikId asing pada POST /api/v1/rules (422 strict)", async () => {
    sebagai(A);
    const res = await POST_RULES(
      new Request("http://localhost/api/v1/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: "injeksi-pemilik",
          title: "Uji Injeksi Pemilik",
          description: "Mencoba menetapkan pemilikId milik admin.",
          category: "custom",
          pemilikId: ADMIN.id,
        }),
      }),
    );
    expect(res.status).toBe(422);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });
});
