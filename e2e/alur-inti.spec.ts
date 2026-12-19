import { test, expect } from "@playwright/test";

test.describe("Alur Inti MODERATOR (Moderation Rules)", () => {
  test.use({ storageState: "playwright/.auth/mod-a.json" });

  test("melihat aturan milik sendiri, tidak melihat milik moderator lain, serta membuat dan menghapus aturan", async ({
    page,
  }) => {
    await page.goto("/rules");

    await expect(
      page.getByText("Filter Promosi Scam (Mod A)"),
    ).toBeVisible();
    await expect(
      page.getByText("Blokir Tautan Phishing (Mod B)"),
    ).not.toBeVisible();

    const kodeUnik = `e2e-rule-${Date.now()}`;
    await page.getByLabel("Kode Aturan (slug)").fill(kodeUnik);
    await page.getByLabel("Judul Aturan").fill("Aturan E2E Otomatis");
    await page
      .getByLabel("Deskripsi")
      .fill("Memverifikasi alur pembuatan dan penghapusan aturan moderasi.");
    await page.getByRole("button", { name: "+ Tambah Aturan" }).click();

    await expect(page.getByText("Aturan tersimpan.")).toBeVisible();
    await expect(page.getByText("Aturan E2E Otomatis")).toBeVisible();

    // Bersihkan aturan uji melalui tombol hapus di kartu yang baru dibuat
    const kartuBaru = page
      .locator("div.rounded-xl.border", { hasText: kodeUnik })
      .first();
    await kartuBaru.getByRole("button", { name: "Hapus" }).click();
    await expect(page.getByText(kodeUnik)).not.toBeVisible();
  });
});

test.describe("Alur Inti ADMIN (Manajemen Pengguna & Peran)", () => {
  test.use({ storageState: "playwright/.auth/admin.json" });

  test("admin dapat membuka /admin/users dan melihat daftar pengguna", async ({
    page,
  }) => {
    await page.goto("/admin/users");

    await expect(page.getByText("admin@piloty.test")).toBeVisible();
    await expect(page.getByText("moderator-a@piloty.test")).toBeVisible();
    await expect(page.getByText("moderator-b@piloty.test")).toBeVisible();
  });
});
