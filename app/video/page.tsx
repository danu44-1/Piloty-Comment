import { Suspense } from "react";
import { connection } from "next/server";
import { getVideos } from "@/lib/data";
import VideoPage from "@/components/video/VideoPage";
import { sesiWajib } from "@/lib/dal";
import VideoLoading from "@/app/video/loading";

async function VideoTerproteksi() {
  await connection();
  await sesiWajib();
  const videos = await getVideos();

  return <VideoPage videos={videos} />;
}

export default function Page() {
  return (
    <Suspense fallback={<VideoLoading />}>
      <VideoTerproteksi />
    </Suspense>
  );
}
