import { test, expect } from "@playwright/test";

test.describe("Pengujian Keamanan Dasar OWASP Top 10:2025", () => {
  test("A02: security headers terpasang dan X-Powered-By dihapus", async ({
    request,
  }) => {
    const res = await request.get("/auth/login");
    const h = res.headers();

    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"]).toContain("object-src 'none'");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["permissions-policy"]).toContain("camera=()");
    expect(h["x-powered-by"]).toBeUndefined();
  });

  test.describe("A05 & A01: XSS Escaping dan CSRF Origin pada sesi sah", () => {
    test.use({ storageState: "playwright/.auth/moderator1.json" });

    test("A05: payload XSS pada aturan moderasi tampil sebagai teks biasa dan tidak dieksekusi", async ({
      page,
    }) => {
      const payload = '<img src=x onerror="window.__xss=1">';
      const kodeXss = `e2e-xss-${Date.now()}`;

      await page.goto("/rules");
      await page.getByLabel("Kode Aturan (slug)").fill(kodeXss);
      await page.getByLabel("Judul Aturan").fill(payload);
      await page.getByLabel("Deskripsi").fill(`Deskripsi uji ${payload}`);
      await page.getByRole("button", { name: "+ Tambah Aturan" }).click();

      await expect(page.getByText("Aturan tersimpan.")).toBeVisible();
      await expect(page.getByText(payload, { exact: true })).toBeVisible();

      const xssDieksekusi = await page.evaluate(
        () => (window as unknown as { __xss?: number }).__xss,
      );
      expect(xssDieksekusi).toBeUndefined();

      // Bersihkan aturan uji
      const kartu = page
        .locator("div.rounded-xl.border", { hasText: kodeXss })
        .first();
      await kartu.getByRole("button", { name: "Hapus" }).click();
    });

    test("A01: POST API dari Origin lintas situs ditolak 403 meski cookie sesi sah", async ({
      request,
    }) => {
      const res = await request.post("/api/v1/rules", {
        headers: {
          Origin: "https://jahat.example",
        },
        data: {
          code: "csrf-e2e-blocked",
          title: "CSRF Blocked",
          description: "Seharusnya ditolak karena Origin asing.",
          category: "custom",
        },
      });

      expect(res.status()).toBe(403);
      expect(res.headers()["content-type"]).toContain(
        "application/problem+json",
      );
      const body = (await res.json()) as { type: string };
      expect(body.type).toContain("csrf-origin-mismatch");
    });
  });

  test.describe("A07: Pesan Galat Netral dan Rate Limiting Login", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("5 percobaan login salah mengembalikan pesan netral, percobaan ke-6 diblokir rate limiter", async ({
      page,
    }) => {
      const emailUji = `bruteforce-${Date.now()}@uji.local`;
      await page.goto("/auth/login");

      for (let i = 1; i <= 5; i++) {
        await page.getByLabel("Email").fill(emailUji);
        await page.getByLabel("Kata sandi").fill(`SalahPassword${i}!`);
        await Promise.all([
          page.waitForResponse(
            (res) =>
              res.url().includes("/auth/login") &&
              res.request().method() === "POST",
          ),
          page.getByRole("button", { name: "Masuk" }).click(),
        ]);
        await expect(page.getByRole("status")).toContainText(
          "Email atau kata sandi salah.",
        );
      }

      // Percobaan ke-6 dalam 1 menit harus diblokir rate limiter
      await page.getByLabel("Email").fill(emailUji);
      await page.getByLabel("Kata sandi").fill("SalahPassword6!");
      await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes("/auth/login") &&
            res.request().method() === "POST",
        ),
        page.getByRole("button", { name: "Masuk" }).click(),
      ]);
      await expect(page.getByRole("status")).toContainText(
        "Terlalu banyak percobaan masuk gagal.",
      );
    });
  });
});
