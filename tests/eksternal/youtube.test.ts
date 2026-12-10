import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ambilMetadataYoutube } from "@/lib/eksternal/youtube";

const balas = (fn: () => Promise<Response>) =>
  vi.stubGlobal("fetch", vi.fn(fn));

describe("ambilMetadataYoutube dengan fetch tiruan", () => {
  it("mengembalikan metadata video dari respons valid", async () => {
    balas(async () =>
      Response.json({
        title: "Cryptography Basics for Beginners",
        author_name: "Piloty Security Lab",
        author_url: "https://www.youtube.com/@PilotySecurityLab",
        thumbnail_url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
        provider_name: "YouTube",
      }),
    );

    const hasil = await ambilMetadataYoutube("dQw4w9WgXcQ");
    expect(hasil).toEqual({
      videoId: "dQw4w9WgXcQ",
      judul: "Cryptography Basics for Beginners",
      kanal: "Piloty Security Lab",
      urlKanal: "https://www.youtube.com/@PilotySecurityLab",
      thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      penyedia: "YouTube",
    });

    const calledUrl = String(vi.mocked(fetch).mock.calls[0][0]);
    expect(calledUrl).toContain("format=json");
    expect(calledUrl).toContain("dQw4w9WgXcQ");
  });

  it("mengembalikan null bila layanan membalas 503", async () => {
    balas(async () => new Response("sibuk", { status: 503 }));
    expect(await ambilMetadataYoutube("dQw4w9WgXcQ")).toBeNull();
  });

  it("mengembalikan null bila format respons berubah", async () => {
    balas(async () => Response.json({ videoTitle: 12345 }));
    expect(await ambilMetadataYoutube("dQw4w9WgXcQ")).toBeNull();
  });

  it("mengembalikan null bila waktu tunggu habis (TimeoutError)", async () => {
    balas(async () => {
      throw new DOMException("habis", "TimeoutError");
    });
    expect(await ambilMetadataYoutube("dQw4w9WgXcQ")).toBeNull();
  });
});
