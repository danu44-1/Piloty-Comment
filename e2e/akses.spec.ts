import { test, expect } from "@playwright/test";

test.describe("Tanpa login (Unauthenticated)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("halaman /rules dan /admin/users dialihkan ke /auth/login", async ({
    page,
  }) => {
    await page.goto("/rules");
    await expect(page).toHaveURL(/\/auth\/login/);

    await page.goto("/admin/users");
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test("POST /api/v1/rules ditolak 401 dan tidak menambah aturan di basis data", async ({
    page,
    browser,
    baseURL,
  }) => {
    const kodeDitolak = "tanpa-sesi-e2e";
    const res = await page.request.post("/api/v1/rules", {
      data: {
        code: kodeDitolak,
        title: "Tanpa Sesi",
        description: "Seharusnya ditolak 401.",
        category: "spam",
      },
    });
    expect(res.status()).toBe(401);
    expect(res.headers()["content-type"]).toContain("application/problem+json");

    // Pastikan tidak ada aturan baru yang tersimpan di basis data melalui sesi admin
    const ctxAdmin = await browser.newContext({
      baseURL,
      storageState: "playwright/.auth/admin.json",
    });
    try {
      const resCek = await ctxAdmin.request.get("/api/v1/rules");
      expect(resCek.status()).toBe(200);
      const daftar = (await resCek.json()) as {
        data: Array<{ code: string }>;
      };
      expect(daftar.data.some((r) => r.code === kodeDitolak)).toBe(false);
    } finally {
      await ctxAdmin.close();
    }
  });

  test("GET /api/v1/users ditolak 401 RFC 9457", async ({ page }) => {
    const resUsers = await page.request.get("/api/v1/users");
    expect(resUsers.status()).toBe(401);
    expect(resUsers.headers()["content-type"]).toContain(
      "application/problem+json",
    );
  });
});

test.describe("Sebagai moderator1 (Peran salah & Anti-IDOR)", () => {
  test.use({ storageState: "playwright/.auth/moderator1.json" });

  test("peran salah: halaman /admin/users menampilkan 403 tanpa daftar email", async ({
    page,
  }) => {
    await page.goto("/admin/users");
    await expect(page.getByText("403 Forbidden")).toBeVisible();
    await expect(page.getByText("Akses Ditolak")).toBeVisible();
    await expect(page.getByText("moderator2@uji.local")).not.toBeVisible();
  });

  test("peran salah: GET dan POST /api/v1/users ditolak 403 tanpa bocor email", async ({
    page,
  }) => {
    const resGet = await page.request.get("/api/v1/users");
    expect(resGet.status()).toBe(403);
    expect(resGet.headers()["content-type"]).toContain(
      "application/problem+json",
    );
    expect(await resGet.text()).not.toContain("@uji.local");

    const resPost = await page.request.post("/api/v1/users", {
      data: {
        email: "tidak-boleh@uji.local",
        kataSandi: "PasswordKuat123!",
      },
    });
    expect(resPost.status()).toBe(403);
    expect(resPost.headers()["content-type"]).toContain(
      "application/problem+json",
    );
  });

  test("peran salah: GET /api/v1/crypto/audit ditolak 403 untuk MODERATOR", async ({
    page,
  }) => {
    const resAudit = await page.request.get("/api/v1/crypto/audit");
    expect(resAudit.status()).toBe(403);
    expect(resAudit.headers()["content-type"]).toContain(
      "application/problem+json",
    );
  });

  test("objek milik moderator2 (ID 9002) menghasilkan 404 tanpa data pada GET, PATCH, dan DELETE", async ({
    page,
    browser,
    baseURL,
  }) => {
    const resGet = await page.request.get("/api/v1/rules/9002");
    expect(resGet.status()).toBe(404);
    expect(resGet.headers()["content-type"]).toContain(
      "application/problem+json",
    );
    expect(await resGet.text()).not.toContain("Blokir Tautan Phishing (Mod 2)");

    const resPatch = await page.request.patch("/api/v1/rules/9002", {
      data: { enabled: false },
    });
    expect(resPatch.status()).toBe(404);

    const resDelete = await page.request.delete("/api/v1/rules/9002");
    expect(resDelete.status()).toBe(404);

    // Pastikan data milik moderator2 tetap utuh
    const ctxMod2 = await browser.newContext({
      baseURL,
      storageState: "playwright/.auth/moderator2.json",
    });
    try {
      const resCheck = await ctxMod2.request.get("/api/v1/rules/9002");
      expect(resCheck.status()).toBe(200);
      const body = (await resCheck.json()) as { title: string; enabled: boolean };
      expect(body.title).toBe("Blokir Tautan Phishing (Mod 2)");
      expect(body.enabled).toBe(true);
    } finally {
      await ctxMod2.close();
    }
  });
});

test.describe("Sebagai admin (Kontrol positif)", () => {
  test.use({ storageState: "playwright/.auth/admin.json" });

  test("daftar pengguna dan audit kriptografi dapat dibaca (200)", async ({
    page,
  }) => {
    const resUsers = await page.request.get("/api/v1/users");
    expect(resUsers.status()).toBe(200);
    expect(await resUsers.text()).toContain("admin@uji.local");

    const resAudit = await page.request.get("/api/v1/crypto/audit");
    expect(resAudit.status()).toBe(200);
  });
});
