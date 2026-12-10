import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

import { revalidateTag } from "next/cache";
import { DELETE, GET, PATCH } from "@/app/api/v1/rules/[id]/route";
import { prisma } from "@/lib/db/prisma";

const reqRule = (id: string, init?: RequestInit) =>
  new Request(`http://localhost/api/v1/rules/${id}`, init);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const jsonPatch = (body: unknown): RequestInit => ({
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

let id = "";

beforeEach(async () => {
  await prisma.moderationRule.deleteMany();
  const rule = await prisma.moderationRule.create({
    data: {
      code: "links",
      title: "Suspicious links",
      description: "Data uji sintetis tautan mencurigakan.",
      category: "links",
      enabled: true,
    },
  });
  id = String(rule.id);
});

describe("/api/v1/rules/{id}", () => {
  it("GET 200 untuk aturan yang ada", async () => {
    const res = await GET(reqRule(id), ctx(id));
    expect(res.status).toBe(200);
    expect((await res.json()).code).toBe("links");
  });

  it("GET 404 untuk aturan yang tidak ada", async () => {
    const res = await GET(reqRule("999999"), ctx("999999"));
    expect(res.status).toBe(404);
  });

  it("PATCH 200 memperbarui aturan dan membatalkan cache tag rules", async () => {
    const res = await PATCH(
      reqRule(id, jsonPatch({ title: "Suspicious links (ketat)", enabled: false })),
      ctx(id),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.title).toBe("Suspicious links (ketat)");
    expect(body.enabled).toBe(false);
    expect(revalidateTag).toHaveBeenCalledWith("rules", "max");
  });

  it("PATCH 422 untuk judul kosong tanpa membatalkan cache", async () => {
    const res = await PATCH(reqRule(id, jsonPatch({ title: "" })), ctx(id));
    expect(res.status).toBe(422);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("DELETE 204 membatalkan cache, lalu GET 404", async () => {
    const delRes = await DELETE(reqRule(id, { method: "DELETE" }), ctx(id));
    expect(delRes.status).toBe(204);
    expect(revalidateTag).toHaveBeenCalledWith("rules", "max");
    const getRes = await GET(reqRule(id), ctx(id));
    expect(getRes.status).toBe(404);
  });

  it("DELETE 404 untuk aturan yang tidak ada", async () => {
    const res = await DELETE(reqRule("999999", { method: "DELETE" }), ctx("999999"));
    expect(res.status).toBe(404);
  });
});
