import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

import { DELETE, GET, PATCH } from "@/app/api/v1/users/[id]/route";
import { GET as GET_SESSIONS } from "@/app/api/v1/users/[id]/sessions/route";
import { prisma } from "@/lib/db/prisma";
import { buatSalt, hashKataSandi } from "@/lib/utils/password";

const reqUser = (id: string, init?: RequestInit) =>
  new Request(`http://localhost/api/v1/users/${id}`, init);
const reqSessions = (id: string) =>
  new Request(`http://localhost/api/v1/users/${id}/sessions`);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const jsonPatch = (body: unknown): RequestInit => ({
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

let idTanpaSesi = "";
let idDenganSesi = "";

beforeEach(async () => {
  await prisma.session.deleteMany();
  await prisma.user.deleteMany();

  const salt1 = buatSalt();
  const user1 = await prisma.user.create({
    data: {
      email: "tanpa.sesi@piloty.test",
      salt: salt1,
      passwordHash: hashKataSandi("Password123!", salt1),
    },
  });
  idTanpaSesi = String(user1.id);

  const salt2 = buatSalt();
  const user2 = await prisma.user.create({
    data: {
      email: "dengan.sesi@piloty.test",
      salt: salt2,
      passwordHash: hashKataSandi("Password123!", salt2),
    },
  });
  idDenganSesi = String(user2.id);

  await prisma.session.create({
    data: {
      userId: user2.id,
      expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000),
    },
  });
});

describe("/api/v1/users/{id} dan /api/v1/users/{id}/sessions", () => {
  it("GET 200 untuk user yang ada", async () => {
    const res = await GET(reqUser(idTanpaSesi), ctx(idTanpaSesi));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.email).toBe("tanpa.sesi@piloty.test");
  });

  it("GET 400 untuk ID bukan bilangan bulat positif", async () => {
    const res = await GET(reqUser("abc"), ctx("abc"));
    expect(res.status).toBe(400);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });

  it("GET 404 untuk user yang tidak ada", async () => {
    const res = await GET(reqUser("999999"), ctx("999999"));
    expect(res.status).toBe(404);
  });

  it("PATCH 200 memperbarui email user", async () => {
    const res = await PATCH(
      reqUser(idTanpaSesi, jsonPatch({ email: "diperbarui@piloty.test" })),
      ctx(idTanpaSesi),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).email).toBe("diperbarui@piloty.test");
  });

  it("PATCH 422 menolak bodi kosong {}", async () => {
    const res = await PATCH(reqUser(idTanpaSesi, jsonPatch({})), ctx(idTanpaSesi));
    expect(res.status).toBe(422);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });

  it("DELETE 409 menolak hapus user yang masih memiliki sesi aktif (onDelete: Restrict)", async () => {
    const res = await DELETE(
      reqUser(idDenganSesi, { method: "DELETE" }),
      ctx(idDenganSesi),
    );
    expect(res.status).toBe(409);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });

  it("DELETE 204 untuk user tanpa sesi, lalu GET 404", async () => {
    const delRes = await DELETE(
      reqUser(idTanpaSesi, { method: "DELETE" }),
      ctx(idTanpaSesi),
    );
    expect(delRes.status).toBe(204);
    const getRes = await GET(reqUser(idTanpaSesi), ctx(idTanpaSesi));
    expect(getRes.status).toBe(404);
  });

  it("GET /sessions 200 mengembalikan daftar sesi milik user", async () => {
    const res = await GET_SESSIONS(reqSessions(idDenganSesi), ctx(idDenganSesi));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveLength(1);
    expect(body.data[0].userId).toBe(Number(idDenganSesi));
  });

  it("GET /sessions 404 untuk user yang tidak ada", async () => {
    const res = await GET_SESSIONS(reqSessions("999999"), ctx("999999"));
    expect(res.status).toBe(404);
  });
});
