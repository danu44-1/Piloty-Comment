import { test as setup, expect } from "@playwright/test";

const AKUN = ["moderator1", "moderator2", "admin"] as const;

for (const akun of AKUN) {
  setup(`masuk sebagai ${akun}`, async ({ page }) => {
    const sandi = process.env.SANDI_UJI?.trim();
    if (!sandi) {
      throw new Error(
        "Variabel SANDI_UJI pada .env.test wajib diisi sebelum menjalankan E2E.",
      );
    }

    await page.goto("/auth/login");
    await page.getByLabel("Email").fill(`${akun}@uji.local`);
    await page.getByLabel("Kata sandi").fill(sandi);
    await page.getByRole("button", { name: "Masuk" }).click();

    await expect(page).toHaveURL(/\/rules/);
    await page.context().storageState({
      path: `playwright/.auth/${akun}.json`,
    });
  });
}
