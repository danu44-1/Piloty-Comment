import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ mode }) => ({
  plugins: [tsconfigPaths(), react()],
  test: {
    coverage: {
      provider: "v8",
      include: [
        "lib/otorisasi.ts",
        "lib/layanan/**/*.ts",
        "lib/scheme/api-*.ts",
        "lib/rate-limit.ts",
        "lib/api/**/*.ts",
        "lib/eksternal/**/*.ts",
        "lib/crypto/**/*.ts",
        "app/rules/actions.ts",
        "app/admin/users/actions.ts",
      ],
      exclude: [
        "**/*.test.{ts,tsx}",
        "lib/db/prisma.ts",
        "lib/auth.ts",
        "lib/dal.ts",
      ],
      reporter: ["text", "html"],
      thresholds: { lines: 70, branches: 60 },
    },
    projects: [
      {
        test: {
          name: "unit",
          include: [
            "{lib,app,components}/**/*.test.{ts,tsx}",
            "tests/unit/**/*.test.ts",
            "tests/eksternal/**/*.test.ts",
            "tests/api/youtube.test.ts",
            "tests/api/rule-idor.test.ts",
            "tests/crypto/alur-utama.test.ts",
            "tests/crypto/fitur-audit-kunci.test.ts",
          ],
          unstubGlobals: true,
        },
      },
      {
        test: {
          name: "integrasi",
          include: [
            "tests/integrasi/**/*.test.ts",
            "tests/api/rules.test.ts",
            "tests/api/rules-id.test.ts",
            "tests/api/akses-rule.test.ts",
            "tests/api/users.test.ts",
            "tests/api/users-id.test.ts",
            "tests/api/keamanan-api.test.ts",
            "tests/aksi/**/*.test.ts",
            "tests/crypto/api-crypto.test.ts",
          ],
          env: loadEnv(mode, process.cwd(), ""), // mode bawaan: "test" -> memuat .env.test
          setupFiles: ["./tests/setup-integrasi.ts"],
          fileParallelism: false, // satu basis data uji dipakai bergantian
          unstubGlobals: true,
        },
      },
    ],
  },
}));
