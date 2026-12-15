import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));

import { ambilSesi } from "@/lib/dal";
import { hapusRule } from "@/app/rules/actions";
import { ubahPeran } from "@/app/admin/users/actions";
import { prisma } from "@/lib/db/prisma";
import type { Pengguna } from "@/lib/otorisasi";
import { A, ADMIN, B, buatDataUji } from "../data-uji";

const sebagai = (p: Pengguna | null) =>
  vi.mocked(ambilSesi).mockResolvedValue(p);

let id = 0;

const kirimHapus = () => {
  const fd = new FormData();
  fd.set("id", String(id));
  return hapusRule({}, fd);
};

const sisaRule = () => prisma.moderationRule.count({ where: { id } });

beforeEach(async () => {
  id = (await buatDataUji()).id;
});

describe("Server Action hapusRule dipanggil langsung", () => {
  it.each<[string, Pengguna | null, string, number]>([
    ["tanpa sesi", null, "Silakan masuk terlebih dahulu.", 1],
    ["pengguna lain (IDOR)", B, "Aturan tidak ditemukan.", 1],
    ["pemilik", A, "Aturan dihapus.", 0],
    ["admin", ADMIN, "Aturan dihapus.", 0],
  ])("%s", async (_nama, p, pesan, jumlahSisa) => {
    sebagai(p);
    expect((await kirimHapus()).pesan).toBe(pesan);
    expect(await sisaRule()).toBe(jumlahSisa);
  });
});

describe("Server Action ubahPeran dipanggil langsung (RBAC & cabut sesi)", () => {
  it("menolak panggilan tanpa sesi", async () => {
    sebagai(null);
    const fd = new FormData();
    fd.set("userId", B.id);
    fd.set("role", "ADMIN");
    const res = await ubahPeran({}, fd);
    expect(res.pesan).toBe("Silakan masuk terlebih dahulu.");
  });

  it("menolak MODERATOR yang mencoba mengubah peran", async () => {
    sebagai(A);
    const fd = new FormData();
    fd.set("userId", A.id);
    fd.set("role", "ADMIN");
    const res = await ubahPeran({}, fd);
    expect(res.pesan).toBe("Akses ditolak.");

    const userA = await prisma.user.findUnique({ where: { id: A.id } });
    expect(userA?.role).toBe("MODERATOR");
  });

  it("menolak ADMIN menurunkan perannya sendiri", async () => {
    sebagai(ADMIN);
    const fd = new FormData();
    fd.set("userId", ADMIN.id);
    fd.set("role", "MODERATOR");
    const res = await ubahPeran({}, fd);
    expect(res.pesan).toBe("Admin tidak dapat menurunkan perannya sendiri.");
  });

  it("mengizinkan ADMIN mengubah peran pengguna lain dan mencabut seluruh sesinya", async () => {
    await prisma.session.create({
      data: {
        id: "sesi-b-lama",
        token: "token-b-lama-sintetis",
        userId: B.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    sebagai(ADMIN);
    const fd = new FormData();
    fd.set("userId", B.id);
    fd.set("role", "ADMIN");
    const res = await ubahPeran({}, fd);

    expect(res.sukses).toBe(true);
    const userB = await prisma.user.findUnique({ where: { id: B.id } });
    expect(userB?.role).toBe("ADMIN");

    const sisaSesiB = await prisma.session.count({ where: { userId: B.id } });
    expect(sisaSesiB).toBe(0);
  });
});
