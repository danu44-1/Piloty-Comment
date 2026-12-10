import { Suspense } from "react";
import { connection } from "next/server";
import CommentsPage from "@/components/comments/CommentsPage";
import { wajibSesi } from "@/lib/scheme/session";
import Loading from "@/app/loading";

async function CommentsTerproteksi() {
  await connection();
  await wajibSesi();
  return <CommentsPage />;
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <CommentsTerproteksi />
    </Suspense>
  );
}
