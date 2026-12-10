import {
  ambilMetadataYoutube,
  DEFAULT_YOUTUBE_VIDEO_ID,
  skemaYoutubeVideoId,
} from "@/lib/eksternal/youtube";
import {
  galatValidasiZod,
  responProblemDetails,
} from "@/lib/api/problem-details";

/**
 * GET /api/v1/youtube/oembed
 * Meneruskan metadata video publik dari YouTube oEmbed API.
 * Query opsional: ?videoId=<11-char YouTube ID> (divalidasi untuk mencegah SSRF).
 * Mengembalikan 200 dengan Cache-Control: no-store atau 503 Problem Details saat layanan gagal.
 */
export async function GET(request?: Request) {
  let videoId = DEFAULT_YOUTUBE_VIDEO_ID;
  let pathname = "/api/v1/youtube/oembed";

  if (request) {
    const parsedUrl = new URL(request.url);
    pathname = parsedUrl.pathname;
    const rawVideoId = parsedUrl.searchParams.get("videoId");

    if (rawVideoId !== null) {
      const validasi = skemaYoutubeVideoId.safeParse(rawVideoId);
      if (!validasi.success) {
        return galatValidasiZod(validasi.error, pathname);
      }
      videoId = validasi.data;
    }
  }

  const metadata = await ambilMetadataYoutube(videoId);
  if (!metadata) {
    return responProblemDetails({
      type: "https://api.piloty.test/errors/service-unavailable",
      title: "Service Unavailable",
      status: 503,
      detail:
        "Layanan metadata YouTube oEmbed belum dapat dihubungi. Coba lagi beberapa saat.",
      instance: pathname,
    });
  }

  return Response.json(metadata, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
