import { Suspense } from "react";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ModerationProvider } from "@/components/moderation/ModerationProvider";
import AppShell from "@/components/layout/AppShell";
import { ambilSesi } from "@/lib/dal";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "PilotyComment | YouTube Moderator",
  description: "Comment moderation dashboard with RBAC and ownership protection.",
};

async function ShellDenganPeran({ children }: { children: React.ReactNode }) {
  const sesi = await ambilSesi();
  return <AppShell isAdmin={sesi?.peran === "ADMIN"}>{children}</AppShell>;
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <ModerationProvider>
          <Suspense fallback={<div className="min-h-screen bg-[#f8f9fc]" />}>
            <ShellDenganPeran>{children}</ShellDenganPeran>
          </Suspense>
        </ModerationProvider>
      </body>
    </html>
  );
}
