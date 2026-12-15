import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));

import { ambilSesi } from "@/lib/dal";
import { DELETE, GET, PATCH } from "@/app/api/v1/users/[id]/route";
import { GET as GET_SESSIONS } from "@/app/api/v1/users/[id]/sessions/route";
import { prisma } from "@/lib/db/prisma";
import { ADMIN } from "../data-uji";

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

const idUser1 = "user-uji-tanpa-sesi";
const idUser2 = "user-uji-dengan-sesi";

beforeEach(async () => {
  await prisma.moderationRule.deleteMany();
  await prisma.session.deleteMany();
  await prisma.account.deleteMany();
  await prisma.user.deleteMany();

  await prisma.user.createMany({
    data: [
      {
        id: idUser1,
        name: "User Tanpa Sesi",
        email: "tanpa.sesi@piloty.test",
        emailVerified: false,
        role: "MODERATOR",
      },
      {
        id: idUser2,
        name: "User Dengan Sesi",
        email: "dengan.sesi@piloty.test",
        emailVerified: false,
        role: "MODERATOR",
      },
    ],
  });

  await prisma.session.create({
    data: {
      id: "sesi-uji-1",
      token: "token-rahasia-tidak-boleh-bocor",
      userId: idUser2,
      expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000),
    },
  });

  vi.mocked(ambilSesi).mockResolvedValue(ADMIN);
});

describe("/api/v1/users/{id} dan /api/v1/users/{id}/sessions (sesi ADMIN)", () => {
  it("GET 200 untuk user yang ada", async () => {
    const res = await GET(reqUser(idUser1), ctx(idUser1));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.email).toBe("tanpa.sesi@piloty.test");
  });

  it("GET 400 untuk ID tidak valid", async () => {
    const res = await GET(reqUser("!"), ctx("!"));
    expect(res.status).toBe(400);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });

  it("GET 404 untuk user yang tidak ada", async () => {
    const res = await GET(reqUser("user-tidak-ada"), ctx("user-tidak-ada"));
    expect(res.status).toBe(404);
  });

  it("PATCH 200 memperbarui email user", async () => {
    const res = await PATCH(
      reqUser(idUser1, jsonPatch({ email: "diperbarui@piloty.test" })),
      ctx(idUser1),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).email).toBe("diperbarui@piloty.test");
  });

  it("PATCH 422 menolak bodi kosong {}", async () => {
    const res = await PATCH(reqUser(idUser1, jsonPatch({})), ctx(idUser1));
    expect(res.status).toBe(422);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });

  it("DELETE 409 menolak ADMIN menghapus akunnya sendiri", async () => {
    const res = await DELETE(
      reqUser(ADMIN.id, { method: "DELETE" }),
      ctx(ADMIN.id),
    );
    expect(res.status).toBe(409);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });

  it("DELETE 204 untuk user target, lalu GET 404", async () => {
    const delRes = await DELETE(
      reqUser(idUser1, { method: "DELETE" }),
      ctx(idUser1),
    );
    expect(delRes.status).toBe(204);
    const getRes = await GET(reqUser(idUser1), ctx(idUser1));
    expect(getRes.status).toBe(404);
  });

  it("GET /sessions 200 mengembalikan daftar sesi milik user tanpa kolom token", async () => {
    const res = await GET_SESSIONS(reqSessions(idUser2), ctx(idUser2));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveLength(1);
    expect(body.data[0].userId).toBe(idUser2);
    expect(body.data[0]).not.toHaveProperty("token");
  });

  it("GET /sessions 404 untuk user yang tidak ada", async () => {
    const res = await GET_SESSIONS(
      reqSessions("user-tidak-ada"),
      ctx("user-tidak-ada"),
    );
    expect(res.status).toBe(404);
  });
});
