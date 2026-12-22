import { z } from "zod";
import { DEFAULT_CHANNEL_ID } from "@/lib/crypto/service";

const skemaChannelId = z
  .string({ error: "channelId harus berupa teks." })
  .trim()
  .regex(/^[A-Za-z0-9_-]{3,48}$/, {
    error: "channelId wajib 3-48 karakter alfanumerik, '-', atau '_'.",
  });

const skemaHex32 = z
  .string({ error: "Kunci publik X25519 harus berupa teks hex." })
  .trim()
  .regex(/^[0-9a-fA-F]{64}$/, {
    error: "Kunci publik X25519 harus berupa 64 karakter hex (32 byte).",
  })
  .transform((v) => v.toLowerCase());

export const skemaChannelQuery = z
  .object({
    channelId: skemaChannelId.optional(),
  })
  .strict();

export const skemaRotateKey = z
  .object({
    channelId: skemaChannelId.default(DEFAULT_CHANNEL_ID),
  })
  .strict();

export const skemaRevokeKey = z
  .object({
    channelId: skemaChannelId.default(DEFAULT_CHANNEL_ID),
    kid: z
      .number({ error: "kid wajib berupa bilangan bulat positif." })
      .int({ error: "kid harus berupa bilangan bulat." })
      .min(1, { error: "kid minimal bernilai 1." }),
    revokedSince: z
      .string({ error: "revokedSince harus berupa timestamp ISO-8601." })
      .datetime({ offset: true, error: "revokedSince harus format ISO-8601 valid." })
      .optional(),
  })
  .strict();

export const skemaExportBundle = z
  .object({
    channelId: skemaChannelId.default(DEFAULT_CHANNEL_ID),
    recipientX25519PubHex: skemaHex32.optional(),
  })
  .strict();

export const skemaVerifyBundle = z
  .object({
    channelId: skemaChannelId.default(DEFAULT_CHANNEL_ID),
    expectedKid: z
      .number({ error: "expectedKid wajib berupa bilangan bulat positif." })
      .int({ error: "expectedKid harus berupa bilangan bulat." })
      .min(1, { error: "expectedKid minimal bernilai 1." }),
    packetBase64: z
      .string({ error: "packetBase64 wajib diisi." })
      .trim()
      .min(80, { error: "Paket base64 terlalu pendek untuk paket hibrida yang valid." })
      .max(200_000, { error: "Ukuran paket melebihi batas yang diizinkan." }),
    archive: z.boolean().default(true),
  })
  .strict();
