import { Suspense } from "react";
import { connection } from "next/server";
import CommentsPage from "@/components/comments/CommentsPage";
import { sesiWajib } from "@/lib/dal";
import Loading from "@/app/loading";

async function CommentsTerproteksi() {
  await connection();
  await sesiWajib();
  return <CommentsPage />;
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <CommentsTerproteksi />
    </Suspense>
  );
}
