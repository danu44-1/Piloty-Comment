import fs from "node:fs";
import path from "node:path";

/**
 * Menyiapkan direktori penyimpanan cookie sesi Playwright (tidak di-commit).
 * Reset migrasi dan seed sintetis dijalankan lebih dulu oleh skrip `npm run db:uji`.
 */
export default function globalSetup() {
  const authDir = path.join(process.cwd(), "playwright", ".auth");
  fs.mkdirSync(authDir, { recursive: true });
}
