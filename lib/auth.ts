import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db/prisma";

const trustedOrigins = Array.from(
  new Set(
    [
      "http://localhost:3000",
      "https://piloty.test",
      process.env.BETTER_AUTH_URL,
    ].filter((v): v is string => Boolean(v)),
  ),
);

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  trustedOrigins,
  session: {
    expiresIn: 60 * 60 * 8, // 8 jam operasional moderasi
    updateAge: 60 * 60, // perbarui masa aktif setiap 1 jam aktivitas
  },
  rateLimit: {
    enabled: true, // aktif di development maupun produksi (OWASP A07:2025)
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  user: {
    additionalFields: {
      role: {
        type: ["MODERATOR", "ADMIN"],
        required: false,
        defaultValue: "MODERATOR",
        input: false, // tidak dapat diisi dari body pendaftaran publik
      },
    },
  },
  plugins: [nextCookies()], // wajib menjadi plugin terakhir
});
