import { test, expect } from "@playwright/test";

test.describe("Akses Tanpa Sesi (Unauthenticated)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("halaman /rules dan /admin/users dialihkan ke /auth/login", async ({
    page,
  }) => {
    await page.goto("/rules");
    await expect(page).toHaveURL(/\/auth\/login/);

    await page.goto("/admin/users");
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test("endpoint API terproteksi menolak dengan 401 RFC 9457", async ({
    request,
  }) => {
    const resRules = await request.get("/api/v1/rules");
    expect(resRules.status()).toBe(401);
    expect(resRules.headers()["content-type"]).toContain(
      "application/problem+json",
    );

    const resUsers = await request.get("/api/v1/users");
    expect(resUsers.status()).toBe(401);
    expect(resUsers.headers()["content-type"]).toContain(
      "application/problem+json",
    );
  });
});

test.describe("Akses Peran Tidak Sesuai (MODERATOR ke Fitur ADMIN)", () => {
  test.use({ storageState: "playwright/.auth/mod-a.json" });

  test("halaman /admin/users menampilkan 403 Akses Ditolak", async ({
    page,
  }) => {
    await page.goto("/admin/users");
    await expect(page.getByText("403 Forbidden")).toBeVisible();
    await expect(page.getByText("Akses Ditolak")).toBeVisible();
    await expect(page.getByText("moderator-b@piloty.test")).not.toBeVisible();
  });

  test("endpoint /api/v1/users menolak MODERATOR dengan 403 Problem Details", async ({
    request,
  }) => {
    const resGet = await request.get("/api/v1/users");
    expect(resGet.status()).toBe(403);
    expect(resGet.headers()["content-type"]).toContain(
      "application/problem+json",
    );

    const resPost = await request.post("/api/v1/users", {
      data: {
        email: "tidak-boleh@piloty.test",
        kataSandi: "PasswordKuat123!",
      },
    });
    expect(resPost.status()).toBe(403);
    expect(resPost.headers()["content-type"]).toContain(
      "application/problem+json",
    );
  });
});

test.describe("Kontrol Kepemilikan Objek / Anti-IDOR (MODERATOR A vs MODERATOR B)", () => {
  test("MODERATOR A ditolak (404) saat membaca, mengubah, dan menghapus aturan milik MODERATOR B", async ({
    browser,
    baseURL,
  }) => {
    const ctxModB = await browser.newContext({
      baseURL,
      storageState: "playwright/.auth/mod-b.json",
    });
    const ctxModA = await browser.newContext({
      baseURL,
      storageState: "playwright/.auth/mod-a.json",
    });

    try {
      const resListB = await ctxModB.request.get("/api/v1/rules");
      expect(resListB.status()).toBe(200);
      const listB = (await resListB.json()) as {
        data: Array<{ id: number; code: string }>;
      };
      const ruleModB = listB.data.find((r) => r.code === "anti-phishing-mod-b");
      expect(ruleModB).toBeDefined();
      const targetId = ruleModB!.id;

      // MODERATOR A mencoba GET, PATCH, DELETE pada ID milik MODERATOR B -> semua 404
      const resGet = await ctxModA.request.get(`/api/v1/rules/${targetId}`);
      expect(resGet.status()).toBe(404);
      expect(resGet.headers()["content-type"]).toContain(
        "application/problem+json",
      );

      const resPatch = await ctxModA.request.patch(`/api/v1/rules/${targetId}`, {
        data: { enabled: false },
      });
      expect(resPatch.status()).toBe(404);

      const resDelete = await ctxModA.request.delete(
        `/api/v1/rules/${targetId}`,
      );
      expect(resDelete.status()).toBe(404);

      // Pastikan data milik MODERATOR B tetap utuh
      const resCheckB = await ctxModB.request.get(`/api/v1/rules/${targetId}`);
      expect(resCheckB.status()).toBe(200);
    } finally {
      await ctxModA.close();
      await ctxModB.close();
    }
  });
});
