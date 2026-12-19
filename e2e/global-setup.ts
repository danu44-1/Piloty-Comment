import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: ".env.test" });

export default function globalSetup() {
  const authDir = path.join(process.cwd(), "playwright", ".auth");
  fs.mkdirSync(authDir, { recursive: true });

  const env = {
    ...process.env,
    DATABASE_URL: process.env.DATABASE_URL ?? "",
    SEED_PASSWORD:
      process.env.SEED_PASSWORD ??
      process.env.DEMO_KATA_SANDI ??
      "DemoPassword123!",
  };

  execSync("npx prisma migrate deploy", { stdio: "inherit", env });
  execSync("npx prisma db seed", { stdio: "inherit", env });
}
