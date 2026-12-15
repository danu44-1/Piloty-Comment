import { Suspense } from "react";
import { connection } from "next/server";
import { getFeaturedVideos } from "@/lib/data";
import Dashboard from "@/components/dashboard/Dashboard";
import { sesiWajib } from "@/lib/dal";
import Loading from "@/app/loading";

async function DashboardTerproteksi() {
  await connection();
  await sesiWajib();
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
