import { Suspense } from "react";
import { connection } from "next/server";
import { getFeaturedVideos } from "@/lib/data";
import Dashboard from "@/components/dashboard/Dashboard";
import { wajibSesi } from "@/lib/scheme/session";
import Loading from "@/app/loading";

async function DashboardTerproteksi() {
  await connection();
  await wajibSesi();
  const featuredVideos = await getFeaturedVideos(2);

  return <Dashboard featuredVideos={featuredVideos} />;
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <DashboardTerproteksi />
    </Suspense>
  );
}
