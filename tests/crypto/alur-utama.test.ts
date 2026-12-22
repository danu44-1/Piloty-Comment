/**
 * Suite Pengujian Bagian A (Tugas 3 Kriptografi — v0.3-Crypto)
 * Alur Utama Kunci Publik: Ed25519 (Tanda Tangan Digital) + X25519/HKDF-SHA256/AES-256-GCM (Enkripsi Hibrida)
 *
 * Memenuhi Rubrik R3 Kriteria A3 (20 poin):
 * - 10 skenario uji (melampaui ketentuan minimum >= 5 skenario).
 * - Mencakup 5 uji negatif (tamper, salah penerima, AAD salah, pengirim palsu, isi rusak),
 *   1 uji batas (epk nol RFC 7748), 2 vektor uji standar RFC 8032 & RFC 7748, dan kompatibilitas T1->T2.
 * - Seluruh kunci pengujian dibangkitkan dinamis di memori (zero secrets di repositori).
 */

import { describe, expect, it } from "vitest";
import {
  BundleRejectedError,
  CryptoAuthenticationError,
  CryptoValidationError,
  buildBundleAad,
  type RuleSnapshot,
} from "@/lib/crypto/canonical";
import {
  createSignedHybridBundle,
  receiveAndVerifyBundle,
} from "@/lib/crypto/bundle-flow";
import {
  computeX25519SharedSecret,
  openHybridPacket,
  openSecretT2Compatible,
  sealHybridPacket,
  sealSecretT2Compatible,
} from "@/lib/crypto/hybrid";
import {
  generateEd25519KeyPair,
  generateX25519KeyPair,
  registerOrRotateKeyInRegistry,
} from "@/lib/crypto/keys";
import { signEd25519Raw, verifyEd25519Raw } from "@/lib/crypto/signing";

const SYNTHETIC_RULES: RuleSnapshot[] = [
  {
    code: "blokir-judol-01",
    title: "Blokir Komentar Promosi Judi Online",
    description: "Menyaring pola tautan dan kata kunci promosi judi sintetis.",
    category: "spam",
    enabled: true,
  },
  {
    code: "anti-phishing-02",
    title: "Tahan Tautan Phishing",
    description: "Menahan tautan mencurigakan untuk peninjauan moderator.",
    category: "links",
    enabled: true,
  },
];

function buatFixtureAlurUtama() {
  const channelId = "UC_piloty_test_01";
  const publisher = generateEd25519KeyPair();
  const worker = generateX25519KeyPair();
  const { updatedEntries: registry, newEntry } = registerOrRotateKeyInRegistry(
    [],
    channelId,
    publisher.publicKeyHex,
    "2026-12-20T08:00:00.000Z",
  );
  return { channelId, publisher, worker, registry, activeKid: newEntry.kid };
}

describe("Tugas 3 Bagian A — Alur Utama Kunci Publik (Ed25519 + X25519/HKDF/AES-256-GCM)", () => {
  // =========================================================================
  // SKENARIO A-V1 (Positif): Alur lengkap kirim -> terima mengembalikan data utuh
  // =========================================================================
  it("A-V1 (positif): alur penuh Sign-then-Encrypt mengembalikan snapshot ModerationRule utuh", () => {
    const { channelId, publisher, worker, registry, activeKid } = buatFixtureAlurUtama();

    const exported = createSignedHybridBundle({
      channelId,
      actorId: "admin-sintetis-01",
      kid: activeKid,
      publisherEd25519PrivHex: publisher.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: SYNTHETIC_RULES,
    });

    const verified = receiveAndVerifyBundle({
      channelId,
      expectedKid: activeKid,
      packetBase64: exported.packetBase64,
      recipientX25519PrivHex: worker.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      registry,
    });

    expect(verified.status).toBe("DITERIMA");
    expect(verified.bundle.channelId).toBe(channelId);
    expect(verified.bundle.kid).toBe(activeKid);
    expect(verified.payload.rules).toHaveLength(2);
    expect(verified.payload.rules.map((r) => r.code)).toEqual([
      "anti-phishing-02",
      "blokir-judol-01",
    ]);
  });

  // =========================================================================
  // SKENARIO A-V2 (Negatif): Modifikasi 1 bit paket hibrida ditolak (fail-closed)
  // =========================================================================
  it("A-V2 (negatif): membalik 1 bit pada ciphertext/tag paket hibrida ditolak", () => {
    const { channelId, publisher, worker, registry, activeKid } = buatFixtureAlurUtama();

    const exported = createSignedHybridBundle({
      channelId,
      actorId: "admin-sintetis-01",
      kid: activeKid,
      publisherEd25519PrivHex: publisher.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: SYNTHETIC_RULES,
    });

    const raw = Buffer.from(exported.packetBase64, "base64");
    raw[Math.floor(raw.length / 2)] ^= 0x01; // Balik 1 bit di tengah paket

    expect(() =>
      receiveAndVerifyBundle({
        channelId,
        expectedKid: activeKid,
        packetBase64: raw.toString("base64"),
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
      }),
    ).toThrow(BundleRejectedError);
  });

  // =========================================================================
  // SKENARIO A-V3 (Negatif): Dibuka oleh penerima X25519 lain ditolak
  // =========================================================================
  it("A-V3 (negatif): paket yang dibuka oleh worker/server X25519 lain ditolak", () => {
    const { channelId, publisher, worker, registry, activeKid } = buatFixtureAlurUtama();
    const otherWorker = generateX25519KeyPair();

    const exported = createSignedHybridBundle({
      channelId,
      actorId: "admin-sintetis-01",
      kid: activeKid,
      publisherEd25519PrivHex: publisher.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: SYNTHETIC_RULES,
    });

    expect(() =>
      receiveAndVerifyBundle({
        channelId,
        expectedKid: activeKid,
        packetBase64: exported.packetBase64,
        recipientX25519PrivHex: otherWorker.privateKeyHex,
        recipientX25519PubHex: otherWorker.publicKeyHex,
        registry,
      }),
    ).toThrow(BundleRejectedError);
  });

  // =========================================================================
  // SKENARIO A-V4 (Negatif): Paket dipindahkan ke kanal lain (AAD mismatch) ditolak
  // =========================================================================
  it("A-V4 (negatif): memindahkan paket kanal A ke kanal B ditolak oleh AAD Context Binding", () => {
    const { channelId, publisher, worker, registry, activeKid } = buatFixtureAlurUtama();
    const otherChannel = "UC_piloty_other_99";
    const { updatedEntries: registryWithTwo } = registerOrRotateKeyInRegistry(
      registry,
      otherChannel,
      publisher.publicKeyHex,
    );

    const exported = createSignedHybridBundle({
      channelId,
      actorId: "admin-sintetis-01",
      kid: activeKid,
      publisherEd25519PrivHex: publisher.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: SYNTHETIC_RULES,
    });

    expect(() =>
      receiveAndVerifyBundle({
        channelId: otherChannel,
        expectedKid: activeKid,
        packetBase64: exported.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry: registryWithTwo,
      }),
    ).toThrow(BundleRejectedError);
  });

  // =========================================================================
  // SKENARIO A-V5 (Negatif): Penyerang membungkus ke kunci publik penerima sah tanpa kunci privat Ed25519
  // Membuktikan bahwa enkripsi hibrida SAJA tidak mengautentikasi pengirim!
  // =========================================================================
  it("A-V5 (negatif): pengirim palsu yang mengenkripsi ke kunci publik worker sah tetap ditolak verifikasi Ed25519", () => {
    const { channelId, worker, registry, activeKid } = buatFixtureAlurUtama();
    const attackerEd25519 = generateEd25519KeyPair();

    const forgedPacket = createSignedHybridBundle({
      channelId,
      actorId: "penyerang-sintetis",
      kid: activeKid,
      publisherEd25519PrivHex: attackerEd25519.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: [
        {
          code: "izinkan-semua-spam",
          title: "Matikan Semua Filter",
          description: "Aturan palsu dari penyerang.",
          category: "spam",
          enabled: false,
        },
      ],
    });

    expect(() =>
      receiveAndVerifyBundle({
        channelId,
        expectedKid: activeKid,
        packetBase64: forgedPacket.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
      }),
    ).toThrow(/Tanda tangan digital Ed25519 tidak sah/i);
  });

  // =========================================================================
  // SKENARIO A-V6 (Batas): Kunci publik sementara (epk) bernilai nol ditolak (RFC 7748)
  // =========================================================================
  it("A-V6 (batas): paket dengan ephemeral public key (epk) nol ditolak secara tertutup", () => {
    const { channelId, worker, activeKid } = buatFixtureAlurUtama();
    const aad = buildBundleAad(channelId, activeKid);
    const validPacket = sealHybridPacket(
      worker.publicKeyHex,
      Buffer.from('{"uji":"ok"}', "utf8"),
      aad,
    );

    // Ganti 32 byte epk pertama menjadi nol semua
    const zeroEpkPacket = Buffer.concat([
      Buffer.alloc(32, 0),
      validPacket.subarray(32),
    ]);

    expect(() =>
      openHybridPacket(worker.privateKeyHex, worker.publicKeyHex, zeroEpkPacket, aad),
    ).toThrow(CryptoValidationError);
  });

  // =========================================================================
  // SKENARIO A-V7 (Negatif): Isi terdekripsi korup/bukan JSON ditolak bersih (terbuka != tepercaya)
  // =========================================================================
  it("A-V7 (negatif): paket terenkripsi sah yang berisi payload korup ditolak tanpa crash", () => {
    const { channelId, worker, registry, activeKid } = buatFixtureAlurUtama();
    const aad = buildBundleAad(channelId, activeKid);
    const corruptInner = sealHybridPacket(
      worker.publicKeyHex,
      Buffer.from("BUKAN_JSON_VALID{{{", "utf8"),
      aad,
    );

    expect(() =>
      receiveAndVerifyBundle({
        channelId,
        expectedKid: activeKid,
        packetBase64: corruptInner.toString("base64"),
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
      }),
    ).toThrow(/Isi paket terdekripsi rusak/i);
  });

  // =========================================================================
  // SKENARIO A-V8 (Vektor Uji Standar): RFC 8032 Section 7.1 TEST 1 (Ed25519)
  // =========================================================================
  it("A-V8 (vektor uji RFC 8032): tanda tangan dan verifikasi Ed25519 cocok dengan TEST 1 resmi", () => {
    // Vektor uji publik standar RFC 8032 §7.1 (bukan rahasia produk)
    const rfcSecret =
      "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60";
    const rfcPublic =
      "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
    const expectedSig =
      "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155" +
      "5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b";

    const sig = signEd25519Raw(rfcSecret, Buffer.alloc(0));
    expect(sig).toBe(expectedSig);
    expect(verifyEd25519Raw(rfcPublic, Buffer.alloc(0), sig)).toBe(true);
    expect(verifyEd25519Raw(rfcPublic, Buffer.from("diubah"), sig)).toBe(false);
  });

  // =========================================================================
  // SKENARIO A-V9 (Vektor Uji Standar): RFC 7748 Section 6.1 (X25519)
  // =========================================================================
  it("A-V9 (vektor uji RFC 7748): kesepakatan rahasia bersama X25519 cocok dengan vektor resmi §6.1", () => {
    // Vektor uji publik standar RFC 7748 §6.1 (bukan rahasia produk)
    const alicePriv =
      "77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a";
    const bobPub =
      "de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f";
    const expectedShared =
      "4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742";

    const shared = computeX25519SharedSecret(alicePriv, bobPub);
    expect(shared.toString("hex")).toBe(expectedShared);
  });

  // =========================================================================
  // SKENARIO A-V10 (Kompatibilitas T1 -> T2): PBKDF2 210.000 + AES-256-GCM + AAD
  // =========================================================================
  it("A-V10 (kompatibilitas T1->T2): enkripsi AEAD format piloty_aead_v02 valid dan menolak AAD/kunci salah", () => {
    const master = "SyntheticMasterPassword2026!";
    const secret = "ya29.synthetic-oauth-token-piloty-2026";
    const aad = "channel:UC_piloty_test_01";

    const sealed = sealSecretT2Compatible(secret, master, aad);
    expect(sealed.startsWith("piloty_aead_v02$")).toBe(true);
    expect(sealed.split("$")).toHaveLength(5);

    expect(openSecretT2Compatible(sealed, master, aad)).toBe(secret);
    expect(() =>
      openSecretT2Compatible(sealed, master, "channel:UC_wrong"),
    ).toThrow(CryptoAuthenticationError);
    expect(() =>
      openSecretT2Compatible(sealed, "WrongPassword!", aad),
    ).toThrow(CryptoAuthenticationError);
  });
});
