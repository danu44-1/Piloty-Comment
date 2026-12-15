import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));

import { ambilSesi } from "@/lib/dal";
import { GET, POST } from "@/app/api/v1/users/route";
import { prisma } from "@/lib/db/prisma";
import { ADMIN } from "../data-uji";

const URL_USERS = "http://localhost/api/v1/users";

const kirimPost = (body: string) =>
  POST(
    new Request(URL_USERS, {
      method: "POST",
      body,
      headers: { "Content-Type": "application/json" },
    }),
  );

const userBaru = {
  name: "Kreator Uji",
  email: "kreator.uji@piloty.test",
  kataSandi: "PasswordKuat123!",
};

beforeEach(async () => {
  await prisma.moderationRule.deleteMany();
  await prisma.session.deleteMany();
  await prisma.account.deleteMany();
  await prisma.user.deleteMany();

  await prisma.user.create({
    data: {
      id: "seed-user-1",
      name: "Seed Uji",
      email: "seed.uji@piloty.test",
      emailVerified: false,
      role: "MODERATOR",
    },
  });

  vi.mocked(ambilSesi).mockResolvedValue(ADMIN);
});

describe("GET dan POST /api/v1/users (dengan sesi ADMIN)", () => {
  it("GET 200 berisi satu user sintetis tanpa kolom rahasia", async () => {
    const res = await GET(new Request(URL_USERS));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveLength(1);
    expect(body.data[0].email).toBe("seed.uji@piloty.test");
    expect(body.data[0]).not.toHaveProperty("salt");
    expect(body.data[0]).not.toHaveProperty("passwordHash");
    expect(body.data[0]).not.toHaveProperty("password");
    expect(body.pagination.total).toBe(1);
  });

  it("GET 422 bila query limit melebihi batas 50", async () => {
    const res = await GET(new Request(`${URL_USERS}?limit=51`));
    expect(res.status).toBe(422);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });

  it("POST 201 membuat user baru ber-role MODERATOR dengan header Location", async () => {
    const res = await kirimPost(JSON.stringify(userBaru));
    expect(res.status).toBe(201);
    expect(res.headers.get("Location")).toMatch(/^\/api\/v1\/users\/.+$/);
    const body = await res.json();
    expect(body.email).toBe(userBaru.email);
    expect(body.role).toBe("MODERATOR");
    expect(body).not.toHaveProperty("passwordHash");
    expect(body).not.toHaveProperty("password");
  });

  it("POST 409 menolak email duplikat (Prisma P2002)", async () => {
    const res = await kirimPost(
      JSON.stringify({
        email: "seed.uji@piloty.test",
        kataSandi: "PasswordBaru123!",
      }),
    );
    expect(res.status).toBe(409);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });
});

describe("POST /api/v1/users menolak masukan salah", () => {
  it.each([
    ["JSON rusak", "{rusak", 400],
    [
      "format email tidak valid",
      JSON.stringify({ ...userBaru, email: "bukan-email" }),
      422,
    ],
    [
      "kata sandi kurang dari 8 karakter",
      JSON.stringify({ ...userBaru, kataSandi: "123" }),
      422,
    ],
  ])("%s", async (_nama, body, status) => {
    const res = await kirimPost(body);
    expect(res.status).toBe(status);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });
});
