import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));

import { revalidateTag } from "next/cache";
import { ambilSesi } from "@/lib/dal";
import { GET, POST } from "@/app/api/v1/rules/route";
import { ADMIN, buatDataUji } from "../data-uji";

const URL_RULES = "http://localhost/api/v1/rules";

const kirimPost = (body: string) =>
  POST(
    new Request(URL_RULES, {
      method: "POST",
      body,
      headers: { "Content-Type": "application/json" },
    }),
  );

const aturanBaru = {
  code: "phishing-url",
  title: "Phishing URL blocker",
  description: "Memblokir tautan pemendek URL yang mencurigakan.",
  category: "links",
  enabled: true,
};

beforeEach(async () => {
  await buatDataUji();
  vi.mocked(ambilSesi).mockResolvedValue(ADMIN);
  vi.mocked(revalidateTag).mockClear();
});

describe("GET dan POST /api/v1/rules", () => {
  it("GET 200 berisi satu aturan moderasi", async () => {
    const res = await GET(new Request(URL_RULES));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toHaveLength(1);
  });

  it("GET 422 menolak kategori kueri di luar pilihan", async () => {
    const res = await GET(new Request(`${URL_RULES}?category=tidak-valid`));
    expect(res.status).toBe(422);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });

  it("POST 201, header Location, dan cache tag rules ditandai basi", async () => {
    const res = await kirimPost(JSON.stringify(aturanBaru));
    expect(res.status).toBe(201);
    expect(res.headers.get("Location")).toMatch(/^\/api\/v1\/rules\/\d+$/);
    expect(revalidateTag).toHaveBeenCalledWith("rules", "max");
  });
});

describe("POST /api/v1/rules menolak masukan salah", () => {
  it.each([
    ["JSON rusak", "{rusak", 400],
    ["judul kosong", JSON.stringify({ ...aturanBaru, title: "" }), 422],
    [
      "kategori di luar pilihan",
      JSON.stringify({ ...aturanBaru, category: "transportasi" }),
      422,
    ],
  ])("%s", async (_nama, body, status) => {
    const res = await kirimPost(body);
    expect(res.status).toBe(status);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
