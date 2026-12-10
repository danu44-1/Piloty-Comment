import "server-only";
import { z } from "zod";

export const DEFAULT_YOUTUBE_VIDEO_ID =
  process.env.YOUTUBE_DEFAULT_VIDEO_ID?.trim() || "dQw4w9WgXcQ";

export const skemaYoutubeVideoId = z
  .string({ error: "videoId wajib berupa teks." })
  .trim()
  .regex(/^[A-Za-z0-9_-]{11}$/, {
    error: "videoId YouTube harus terdiri dari 11 karakter alfanumerik, '-' atau '_'.",
  });

const SkemaYoutubeOembed = z.object({
  title: z.string().min(1),
  author_name: z.string().min(1),
  author_url: z.string().url(),
  thumbnail_url: z.string().url(),
  provider_name: z.string().min(1),
});

export type MetadataYoutube = {
  videoId: string;
  judul: string;
  kanal: string;
  urlKanal: string;
  thumbnailUrl: string;
  penyedia: string;
};

/**
 * Mengambil metadata publik video YouTube dari layanan eksternal YouTube oEmbed API.
 * Berjalan khusus di server (server-only), dibatasi timeout 3 detik, memvalidasi
 * respons dengan Zod, dan selalu mengembalikan MetadataYoutube atau null saat gagal.
 */
export async function ambilMetadataYoutube(
  videoId: string = DEFAULT_YOUTUBE_VIDEO_ID,
): Promise<MetadataYoutube | null> {
  const validId = skemaYoutubeVideoId.safeParse(videoId);
  if (!validId.success) {
    console.error("youtube: videoId tidak valid");
    return null;
  }

  const baseUrl =
    process.env.YOUTUBE_OEMBED_URL?.trim() || "https://www.youtube.com/oembed";

  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch (e) {
    console.error("youtube: URL konfigurasi tidak valid", (e as Error).name);
    return null;
  }

  url.searchParams.set("url", `https://www.youtube.com/watch?v=${validId.data}`);
  url.searchParams.set("format", "json");

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) {
      console.error("youtube: status", res.status);
      return null;
    }

    const hasil = SkemaYoutubeOembed.safeParse(await res.json());
    if (!hasil.success) {
      console.error("youtube: format respons berubah");
      return null;
    }

    return {
      videoId: validId.data,
      judul: hasil.data.title,
      kanal: hasil.data.author_name,
      urlKanal: hasil.data.author_url,
      thumbnailUrl: hasil.data.thumbnail_url,
      penyedia: hasil.data.provider_name,
    };
  } catch (e) {
    // TimeoutError (lebih dari 3 detik) atau galat jaringan/DNS (TypeError)
    console.error("youtube: gagal", (e as Error).name);
    return null;
  }
}
