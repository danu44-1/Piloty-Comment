import { test as setup, expect } from "@playwright/test";

const SANDI_UJI =
  process.env.SEED_PASSWORD?.trim() ||
  process.env.DEMO_KATA_SANDI?.trim() ||
  "DemoPassword123!";

const AKUN = [
  { peran: "admin", email: "admin@piloty.test" },
  { peran: "mod-a", email: "moderator-a@piloty.test" },
  { peran: "mod-b", email: "moderator-b@piloty.test" },
] as const;

for (const akun of AKUN) {
  setup(`masuk sebagai ${akun.peran}`, async ({ page }) => {
    await page.goto("/auth/login");
    await page.getByLabel("Email").fill(akun.email);
    await page.getByLabel("Kata sandi").fill(SANDI_UJI);
    await page.getByRole("button", { name: "Masuk" }).click();

    await expect(page).toHaveURL(/\/rules/);
    await page.context().storageState({
      path: `playwright/.auth/${akun.peran}.json`,
    });
  });
}
