import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    moderationRule: {
      updateMany: vi.fn(),
      findFirst: vi.fn(),
    },
  },
}));

import { ambilSesi } from "@/lib/dal";
import { prisma } from "@/lib/db/prisma";
import { PATCH } from "@/app/api/v1/rules/[id]/route";

const ubah = (id: string) =>
  PATCH(
    new Request(`http://localhost:3000/api/v1/rules/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Judul aturan baru" }),
    }),
    { params: Promise.resolve({ id }) },
  );

describe("PATCH /api/v1/rules/[id] — uji regresi anti-IDOR & cakupan ADMIN (mock)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("tanpa sesi menghasilkan 401 dan tidak menyentuh basis data", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);

    const res = await ubah("1");

    expect(res.status).toBe(401);
    expect(prisma.moderationRule.updateMany).not.toHaveBeenCalled();
  });

  it("MODERATOR Budi tidak dapat mengubah aturan milik Ani (IDOR -> 404 dengan filter pemilikId)", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-budi",
      peran: "MODERATOR",
    });
    vi.mocked(prisma.moderationRule.updateMany).mockResolvedValue({ count: 0 });

    const res = await ubah("1");

    expect(res.status).toBe(404);
    expect(prisma.moderationRule.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1, pemilikId: "u-budi" },
      }),
    );
  });

  it("ADMIN dapat mengubah aturan milik Ani (200) tanpa pembatasan pemilikId", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-admin",
      peran: "ADMIN",
    });
    vi.mocked(prisma.moderationRule.updateMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.moderationRule.findFirst).mockResolvedValue({
      id: 1,
      code: "lab-ani-aktif",
      title: "Judul aturan baru",
      description: "Deskripsi",
      category: "spam",
      enabled: true,
      pemilikId: "u-ani",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await ubah("1");

    expect(res.status).toBe(200);
    expect(prisma.moderationRule.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
      }),
    );
    const arg = vi.mocked(prisma.moderationRule.updateMany).mock.calls[0]?.[0];
    expect(arg?.where).not.toHaveProperty("pemilikId");
  });
});
