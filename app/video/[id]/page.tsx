import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import VideoDetail from "@/components/video/VideoDetail";
import { getVideoById } from "@/lib/data";
import { wajibSesi } from "@/lib/scheme/session";
import Loading from "@/app/video/[id]/loading";

type VideoDetailsPageProps = {
  params: Promise<{ id: string }>;
};

async function VideoDetailTerproteksi({ params }: VideoDetailsPageProps) {
  await connection();
  await wajibSesi();
  const { id } = await params;
  const video = await getVideoById(id);

  if (!video) {
    notFound();
  }

  return <VideoDetail video={video} />;
}

export default function VideoDetailsPage({ params }: VideoDetailsPageProps) {
  return (
    <Suspense fallback={<Loading />}>
      <VideoDetailTerproteksi params={params} />
    </Suspense>
  );
}
