import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/eksternal/youtube", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/eksternal/youtube")>();
  return {
    ...actual,
    ambilMetadataYoutube: vi.fn(),
  };
});

import { ambilMetadataYoutube } from "@/lib/eksternal/youtube";
import { GET } from "@/app/api/v1/youtube/oembed/route";

describe("GET /api/v1/youtube/oembed", () => {
  it("200 dan Cache-Control no-store bila data tersedia", async () => {
    const contoh = {
      videoId: "dQw4w9WgXcQ",
      judul: "Cryptography Basics for Beginners",
      kanal: "Piloty Security Lab",
      urlKanal: "https://www.youtube.com/@PilotySecurityLab",
      thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      penyedia: "YouTube",
    };

    vi.mocked(ambilMetadataYoutube).mockResolvedValue(contoh);

    const res = await GET(new Request("http://localhost/api/v1/youtube/oembed"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual(contoh);
  });

  it("503 Problem Details bila layanan eksternal gagal", async () => {
    vi.mocked(ambilMetadataYoutube).mockResolvedValue(null);

    const res = await GET(new Request("http://localhost/api/v1/youtube/oembed"));
    expect(res.status).toBe(503);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
  });

  it("422 Problem Details bila parameter videoId tidak valid", async () => {
    const res = await GET(
      new Request("http://localhost/api/v1/youtube/oembed?videoId=invalid!"),
    );
    expect(res.status).toBe(422);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
    expect(ambilMetadataYoutube).not.toHaveBeenCalled();
  });
});
