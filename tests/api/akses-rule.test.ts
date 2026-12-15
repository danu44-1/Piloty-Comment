import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));

import { ambilSesi } from "@/lib/dal";
import { DELETE, GET, PATCH } from "@/app/api/v1/rules/[id]/route";
import { GET as daftarPengguna } from "@/app/api/v1/users/route";
import type { Pengguna } from "@/lib/otorisasi";
import { A, ADMIN, B, buatDataUji } from "../data-uji";

const sebagai = (p: Pengguna | null) =>
  vi.mocked(ambilSesi).mockResolvedValue(p);

let id = "";

const ctx = () => ({ params: Promise.resolve({ id }) });

const ambil = () =>
  GET(new Request(`http://localhost/api/v1/rules/${id}`), ctx());

const ubah = () =>
  PATCH(
    new Request(`http://localhost/api/v1/rules/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    }),
    ctx(),
  );

const hapus = () =>
  DELETE(
    new Request(`http://localhost/api/v1/rules/${id}`, { method: "DELETE" }),
    ctx(),
  );

beforeEach(async () => {
  id = String((await buatDataUji()).id);
});

describe("DELETE /api/v1/rules/{id} (matriks akses & anti-IDOR)", () => {
  it.each<[string, number, Pengguna | null]>([
    ["tanpa sesi", 401, null],
    ["pengguna lain (IDOR)", 404, B],
    ["pemilik", 204, A],
    ["admin", 204, ADMIN],
  ])("%s menghasilkan %d", async (_nama, status, p) => {
    sebagai(p);
    expect((await hapus()).status).toBe(status);
  });
});

describe("GET dan PATCH /api/v1/rules/{id} (kepemilikan objek)", () => {
  it.each<[string, number, Pengguna | null]>([
    ["tanpa sesi", 401, null],
    ["pengguna lain (IDOR)", 404, B],
    ["pemilik", 200, A],
    ["admin", 200, ADMIN],
  ])("GET oleh %s menghasilkan %d", async (_nama, status, p) => {
    sebagai(p);
    expect((await ambil()).status).toBe(status);
  });

  it.each<[string, number, Pengguna | null]>([
    ["tanpa sesi", 401, null],
    ["pengguna lain (IDOR)", 404, B],
    ["pemilik", 200, A],
    ["admin", 200, ADMIN],
  ])("PATCH oleh %s menghasilkan %d", async (_nama, status, p) => {
    sebagai(p);
    expect((await ubah()).status).toBe(status);
  });
});

describe("GET /api/v1/users (khusus ADMIN: 401 vs 403 vs 200)", () => {
  it.each<[string, number, Pengguna | null]>([
    ["tanpa sesi", 401, null],
    ["MODERATOR (bukan admin)", 403, A],
    ["ADMIN", 200, ADMIN],
  ])("%s menghasilkan %d", async (_nama, status, p) => {
    sebagai(p);
    const res = await daftarPengguna(new Request("http://localhost/api/v1/users"));
    expect(res.status).toBe(status);
    if (status === 401 || status === 403) {
      expect(res.headers.get("Content-Type")).toContain("application/problem+json");
    }
  });
});
