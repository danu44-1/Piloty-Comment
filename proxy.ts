import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Pengalihan optimistik: hanya memeriksa keberadaan cookie sesi Better Auth,
 * BUKAN keabsahan sesi ataupun peran pengguna.
 * Pengamanan sebenarnya ditegakkan di DAL (lib/dal.ts), Server Action, dan Route Handler.
 */
export async function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/auth/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/comments/:path*",
    "/rules/:path*",
    "/settings/:path*",
    "/video/:path*",
    "/admin/:path*",
  ],
};
