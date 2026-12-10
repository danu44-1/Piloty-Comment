import { Suspense } from "react";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ModerationProvider } from "@/components/moderation/ModerationProvider";
import AppShell from "@/components/layout/AppShell";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "PilotyComment | YouTube Moderator",
  description: "Comment moderation dashboard demo.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <ModerationProvider>
          <Suspense fallback={<div className="min-h-screen bg-[#f8f9fc]" />}>
            <AppShell>{children}</AppShell>
          </Suspense>
        </ModerationProvider>
      </body>
    </html>
  );
}
