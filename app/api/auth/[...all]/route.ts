import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import {
  catatPeristiwaKeamanan,
  ekstrakIpKlien,
  samarkanAkun,
} from "@/lib/security-log";

const handler = toNextJsHandler(auth);

export const GET = handler.GET;

export async function POST(request: Request) {
  const pathname = new URL(request.url).pathname;
  const isEmailSignIn = pathname.endsWith("/sign-in/email");
  const ip = ekstrakIpKlien(request.headers);

  let accountHash: string | undefined;
  if (isEmailSignIn) {
    try {
      const cloned = request.clone();
      const body = (await cloned.json()) as { email?: unknown };
      if (typeof body?.email === "string") {
        accountHash = samarkanAkun(body.email);
      }
    } catch {
      // Abaikan body non-JSON; Better Auth akan menanganinya
    }
  }

  const response = await handler.POST(request);

  if (isEmailSignIn) {
    if (response.status >= 200 && response.status < 300) {
      catatPeristiwaKeamanan("auth.login.success", {
        rute: pathname,
        ip,
        account: accountHash,
        status: response.status,
      });
    } else if (response.status === 429) {
      catatPeristiwaKeamanan("auth.login.rate_limited", {
        rute: pathname,
        ip,
        account: accountHash,
        alasan: "better-auth-rate-limited",
        status: 429,
      });
    } else {
      catatPeristiwaKeamanan("auth.login.failed", {
        rute: pathname,
        ip,
        account: accountHash,
        alasan: "kredensial-tidak-cocok",
        status: response.status,
      });
    }
  }

  return response;
}
