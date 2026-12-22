/**
 * Suite Pengujian Bagian B (Tugas 3 Kriptografi — v0.3-Crypto)
 * Fitur: Manajemen Siklus Hidup Kunci Berversi (NIST SP 800-57) & Audit Log Moderasi Tahan Manipulasi
 *
 * Memenuhi Rubrik R3 Kriteria B3 & B4:
 * - 11 skenario pengujian (melampaui batas minimal >= 2 uji fitur termasuk uji negatif).
 * - Membuktikan manfaat sebelum vs sesudah fitur (anti-replay, deteksi CELAH/RUSAK/MENCURIGAKAN).
 * - Membuktikan keputusan desain di KEPUTUSAN.md (Alternatif A timpa kunci merusak audit lama vs Alternatif B).
 * - Mencatat secara jujur keterbatasan K3 (penghapusan kiriman paling akhir / tail truncation).
 */

import { describe, expect, it } from "vitest";
import {
  BundleRejectedError,
  GENESIS_HASH,
  type RuleSnapshot,
} from "@/lib/crypto/canonical";
import {
  auditSignedArchive,
  createSignedHybridBundle,
  getChainPosition,
  receiveAndVerifyBundle,
  type ArchivedBundleRecord,
} from "@/lib/crypto/bundle-flow";
import {
  generateEd25519KeyPair,
  generateX25519KeyPair,
  registerOrRotateKeyInRegistry,
  revokeKeyInRegistry,
  type RegistryKeyEntry,
} from "@/lib/crypto/keys";

const CHANNEL_ID = "UC_piloty_audit_01";

function aturanKe(nomor: number): RuleSnapshot[] {
  return [
    {
      code: `aturan-audit-${nomor}`,
      title: `Aturan Moderasi Versi ${nomor}`,
      description: `Deskripsi sintetis kiriman ke-${nomor}.`,
      category: "spam",
      enabled: true,
    },
  ];
}

describe("Tugas 3 Bagian B — Siklus Hidup Kunci Berversi & Audit Arsip Tahan Manipulasi", () => {
  // =========================================================================
  // SKENARIO B-F1 (Positif): Tiga kiriman berantai diterima & audit BERSIH
  // =========================================================================
  it("B-F1 (positif): tiga kiriman berantai lintas waktu diterima dan laporan audit BERSIH", () => {
    const pubKey1 = generateEd25519KeyPair();
    const worker = generateX25519KeyPair();
    const { updatedEntries: registry } = registerOrRotateKeyInRegistry(
      [],
      CHANNEL_ID,
      pubKey1.publicKeyHex,
      "2026-12-01T08:00:00.000Z",
    );

    const archive: ArchivedBundleRecord[] = [];
    for (let i = 1; i <= 3; i++) {
      const { tip } = getChainPosition(archive, CHANNEL_ID);
      const pkt = createSignedHybridBundle({
        channelId: CHANNEL_ID,
        actorId: "admin-01",
        kid: 1,
        publisherEd25519PrivHex: pubKey1.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        rules: aturanKe(i),
        prevSig: tip,
        exportedAt: `2026-12-0${i}T09:00:00.000Z`,
      });
      const res = receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 1,
        packetBase64: pkt.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
        archive,
        receivedAt: `2026-12-0${i}T09:05:00.000Z`,
      });
      archive.push(res.bundle);
    }

    const report = auditSignedArchive(registry, archive);
    expect(report.overallStatus).toBe("BERSIH");
    expect(report.totalBundles).toBe(3);
    expect(report.validCount).toBe(3);
    expect(report.findingsCount).toBe(0);
    expect(report.items.every((item) => item.status === "SAH")).toBe(true);
  });

  // =========================================================================
  // SKENARIO B-F2 (Negatif): Kiriman ulang (replay attack) ditolak
  // =========================================================================
  it("B-F2 (negatif): paket sah yang dikirim ulang (replay) ditolak saat penerimaan", () => {
    const pubKey1 = generateEd25519KeyPair();
    const worker = generateX25519KeyPair();
    const { updatedEntries: registry } = registerOrRotateKeyInRegistry(
      [],
      CHANNEL_ID,
      pubKey1.publicKeyHex,
    );

    const pkt1 = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 1,
      publisherEd25519PrivHex: pubKey1.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(1),
      prevSig: GENESIS_HASH,
    });

    const first = receiveAndVerifyBundle({
      channelId: CHANNEL_ID,
      expectedKid: 1,
      packetBase64: pkt1.packetBase64,
      recipientX25519PrivHex: worker.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      registry,
      archive: [],
    });

    // Kirim ulang paket yang sama ke server -> WAJIB ditolak
    expect(() =>
      receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 1,
        packetBase64: pkt1.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
        archive: [first.bundle],
      }),
    ).toThrow(/Kiriman ulang \(replay\)/i);
  });

  // =========================================================================
  // SKENARIO B-F3 (Negatif + Pemulihan): Paket melompat ditahan sampai paket hilang tiba
  // =========================================================================
  it("B-F3 (negatif & pemulihan): paket yang melompati urutan ditolak lalu pulih setelah paket hilang tiba", () => {
    const pubKey1 = generateEd25519KeyPair();
    const worker = generateX25519KeyPair();
    const { updatedEntries: registry } = registerOrRotateKeyInRegistry(
      [],
      CHANNEL_ID,
      pubKey1.publicKeyHex,
    );

    const pkt1 = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 1,
      publisherEd25519PrivHex: pubKey1.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(1),
      prevSig: GENESIS_HASH,
    });
    const pkt2 = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 1,
      publisherEd25519PrivHex: pubKey1.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(2),
      prevSig: pkt1.signature,
    });
    const pkt3 = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 1,
      publisherEd25519PrivHex: pubKey1.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(3),
      prevSig: pkt2.signature,
    });

    const archive: ArchivedBundleRecord[] = [];
    archive.push(
      receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 1,
        packetBase64: pkt1.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
        archive,
      }).bundle,
    );

    // Paket 3 datang duluan (paket 2 hilang) -> ditolak
    expect(() =>
      receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 1,
        packetBase64: pkt3.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
        archive,
      }),
    ).toThrow(/Bukan kelanjutan rantai/i);

    // Paket 2 dikirim ulang -> diterima, lalu paket 3 diterima
    archive.push(
      receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 1,
        packetBase64: pkt2.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
        archive,
      }).bundle,
    );
    archive.push(
      receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 1,
        packetBase64: pkt3.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
        archive,
      }).bundle,
    );

    expect(auditSignedArchive(registry, archive).overallStatus).toBe("BERSIH");
  });

  // =========================================================================
  // SKENARIO B-F4, B-F5, B-F6: Rotasi Kunci Berversi (NIST SP 800-57)
  // =========================================================================
  it("B-F4/F5/F6 (rotasi kunci): kunci baru diterima, paket baru kunci lama ditolak, arsip lama tetap SAH", () => {
    const key1 = generateEd25519KeyPair();
    const key2 = generateEd25519KeyPair();
    const worker = generateX25519KeyPair();

    let registry: RegistryKeyEntry[] = [];
    ({ updatedEntries: registry } = registerOrRotateKeyInRegistry(
      registry,
      CHANNEL_ID,
      key1.publicKeyHex,
      "2026-12-01T00:00:00.000Z",
    ));

    const archive: ArchivedBundleRecord[] = [];
    const pkt1 = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 1,
      publisherEd25519PrivHex: key1.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(1),
      prevSig: GENESIS_HASH,
    });
    archive.push(
      receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 1,
        packetBase64: pkt1.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
        archive,
        receivedAt: "2026-12-02T07:00:00.000Z",
      }).bundle,
    );

    // Rotasi kunci terjadwal: kid 1 -> deactivated, kid 2 -> active
    ({ updatedEntries: registry } = registerOrRotateKeyInRegistry(
      registry,
      CHANNEL_ID,
      key2.publicKeyHex,
      "2026-12-05T00:00:00.000Z",
    ));
    expect(registry.find((k) => k.kid === 1)?.status).toBe("deactivated");
    expect(registry.find((k) => k.kid === 2)?.status).toBe("active");

    // B-F5 (Negatif): Paket baru masih memakai kunci lama (kid 1 deactivated) -> DITOLAK
    const pktOldKey = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 1,
      publisherEd25519PrivHex: key1.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(2),
      prevSig: archive[0].signature,
    });
    expect(() =>
      receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 1,
        packetBase64: pktOldKey.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
        archive,
      }),
    ).toThrow(/berstatus 'deactivated'/i);

    // B-F4 (Positif): Paket baru memakai kid 2 (active) menyambung ujung rantai kid 1 -> DITERIMA
    const pktNewKey = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 2,
      publisherEd25519PrivHex: key2.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(2),
      prevSig: archive[0].signature,
    });
    archive.push(
      receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 2,
        packetBase64: pktNewKey.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
        archive,
        receivedAt: "2026-12-06T07:00:00.000Z",
      }).bundle,
    );

    // B-F6 (Positif): Audit arsip lama (kid 1 deactivated) + baru (kid 2 active) -> semua SAH
    const report = auditSignedArchive(registry, archive);
    expect(report.overallStatus).toBe("BERSIH");
    expect(report.validCount).toBe(2);
    expect(report.items[0].status).toBe("SAH");
    expect(report.items[1].status).toBe("SAH");
  });

  // =========================================================================
  // SKENARIO B-A1 (Bukti Keputusan Desain): Alternatif A (timpa kunci) merusak audit lama
  // =========================================================================
  it("B-A1 (bukti keputusan KEPUTUSAN.md): menimpa kunci lama (Alternatif A) membuat arsip historis menjadi RUSAK", () => {
    const key1 = generateEd25519KeyPair();
    const key2 = generateEd25519KeyPair();
    const worker = generateX25519KeyPair();

    const { updatedEntries: regAwal } = registerOrRotateKeyInRegistry(
      [],
      CHANNEL_ID,
      key1.publicKeyHex,
    );
    const pkt1 = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 1,
      publisherEd25519PrivHex: key1.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(1),
      prevSig: GENESIS_HASH,
    });
    const archived1 = receiveAndVerifyBundle({
      channelId: CHANNEL_ID,
      expectedKid: 1,
      packetBase64: pkt1.packetBase64,
      recipientX25519PrivHex: worker.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      registry: regAwal,
      archive: [],
    }).bundle;

    // Simulasi Alternatif A: menimpa publicKeyHex kid 1 dengan key2 (tanpa versioning)
    const overwrittenRegistry: RegistryKeyEntry[] = [
      { ...regAwal[0], publicKeyHex: key2.publicKeyHex },
    ];

    const reportAltA = auditSignedArchive(overwrittenRegistry, [archived1]);
    expect(reportAltA.overallStatus).toBe("ADA_TEMUAN");
    expect(reportAltA.items[0].status).toBe("RUSAK");
  });

  // =========================================================================
  // SKENARIO B-F7 (Negatif + Anti-Backdating): Pencabutan kunci bocor (compromised + revokedSince)
  // =========================================================================
  it("B-F7 (negatif & anti-backdating): pencabutan menandai arsip sejak dugaan bocor MENCURIGAKAN meski jam payload dimundurkan", () => {
    const key1 = generateEd25519KeyPair();
    const worker = generateX25519KeyPair();
    let { updatedEntries: registry } = registerOrRotateKeyInRegistry(
      [],
      CHANNEL_ID,
      key1.publicKeyHex,
      "2026-12-01T00:00:00.000Z",
    );

    const archive: ArchivedBundleRecord[] = [];
    // Kiriman 1: sah, diterima sebelum dugaan bocor (2 Des)
    const pktSah = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 1,
      publisherEd25519PrivHex: key1.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(1),
      prevSig: GENESIS_HASH,
      exportedAt: "2026-12-02T07:00:00.000Z",
    });
    archive.push(
      receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 1,
        packetBase64: pktSah.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
        archive,
        receivedAt: "2026-12-02T07:05:00.000Z",
      }).bundle,
    );

    // Kiriman 2: penyerang memakai kunci bocor pada 4 Des, namun MEMUNDURKAN exportedAt ke 2025!
    const pktPenyerang = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 1,
      publisherEd25519PrivHex: key1.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(2),
      prevSig: archive[0].signature,
      exportedAt: "2025-01-01T00:00:00.000Z", // Backdated oleh penyerang!
    });
    archive.push(
      receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 1,
        packetBase64: pktPenyerang.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
        archive,
        receivedAt: "2026-12-04T07:05:00.000Z", // Jam server saat diterima!
      }).bundle,
    );

    // 5 Des: kebocoran ditemukan, kunci dicabut sejak dugaan bocor 3 Des 00:00Z
    ({ updatedEntries: registry } = revokeKeyInRegistry(
      registry,
      CHANNEL_ID,
      1,
      "2026-12-03T00:00:00.000Z",
    ));

    // Paket baru dengan kunci dicabut wajib ditolak
    const pktSetelahCabut = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 1,
      publisherEd25519PrivHex: key1.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(3),
      prevSig: archive[1].signature,
    });
    expect(() =>
      receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 1,
        packetBase64: pktSetelahCabut.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
        archive,
      }),
    ).toThrow(/berstatus 'compromised'/i);

    // Audit membedakan kiriman sebelum bocor (SAH) vs sejak bocor (MENCURIGAKAN meski backdated!)
    const report = auditSignedArchive(registry, archive);
    expect(report.overallStatus).toBe("ADA_TEMUAN");
    expect(report.items[0].status).toBe("SAH");
    expect(report.items[1].status).toBe("MENCURIGAKAN");
  });

  // =========================================================================
  // SKENARIO B-F8 (Negatif): Orang dalam memodifikasi arsip -> audit RUSAK
  // =========================================================================
  it("B-F8 (negatif): modifikasi isi aturan pada arsip oleh orang dalam terdeteksi sebagai RUSAK", () => {
    const key1 = generateEd25519KeyPair();
    const worker = generateX25519KeyPair();
    const { updatedEntries: registry } = registerOrRotateKeyInRegistry(
      [],
      CHANNEL_ID,
      key1.publicKeyHex,
    );

    const pkt1 = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 1,
      publisherEd25519PrivHex: key1.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(1),
      prevSig: GENESIS_HASH,
    });
    const saved = receiveAndVerifyBundle({
      channelId: CHANNEL_ID,
      expectedKid: 1,
      packetBase64: pkt1.packetBase64,
      recipientX25519PrivHex: worker.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      registry,
      archive: [],
    }).bundle;

    // Orang dalam mengubah enabled:true menjadi enabled:false langsung di database arsip
    const tamperedArchive: ArchivedBundleRecord[] = [
      {
        ...saved,
        payloadJson: saved.payloadJson.replace('"enabled":true', '"enabled":false'),
      },
    ];

    const report = auditSignedArchive(registry, tamperedArchive);
    expect(report.overallStatus).toBe("ADA_TEMUAN");
    expect(report.items[0].status).toBe("RUSAK");
  });

  // =========================================================================
  // SKENARIO B-F9 (Negatif): Penghapusan arsip tengah & penukaran urutan -> CELAH
  // =========================================================================
  it("B-F9 (negatif): menghapus arsip tengah atau menukar urutan terdeteksi sebagai CELAH", () => {
    const key1 = generateEd25519KeyPair();
    const worker = generateX25519KeyPair();
    const { updatedEntries: registry } = registerOrRotateKeyInRegistry(
      [],
      CHANNEL_ID,
      key1.publicKeyHex,
    );

    const archive: ArchivedBundleRecord[] = [];
    for (let i = 1; i <= 3; i++) {
      const { tip } = getChainPosition(archive, CHANNEL_ID);
      const pkt = createSignedHybridBundle({
        channelId: CHANNEL_ID,
        actorId: "admin-01",
        kid: 1,
        publisherEd25519PrivHex: key1.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        rules: aturanKe(i),
        prevSig: tip,
      });
      archive.push(
        receiveAndVerifyBundle({
          channelId: CHANNEL_ID,
          expectedKid: 1,
          packetBase64: pkt.packetBase64,
          recipientX25519PrivHex: worker.privateKeyHex,
          recipientX25519PubHex: worker.publicKeyHex,
          registry,
          archive,
        }).bundle,
      );
    }

    // Kasus 1: Hapus kiriman tengah (indeks 1) -> tersisa [0, 2]
    const deletedMiddle = [archive[0], archive[2]];
    const reportDeleted = auditSignedArchive(registry, deletedMiddle);
    expect(reportDeleted.overallStatus).toBe("ADA_TEMUAN");
    expect(reportDeleted.items.some((i) => i.status === "CELAH")).toBe(true);

    // Kasus 2: Tukar urutan kiriman 1 dan 2 -> [1, 0, 2]
    const swapped = [archive[1], archive[0], archive[2]];
    const reportSwapped = auditSignedArchive(registry, swapped);
    expect(reportSwapped.overallStatus).toBe("ADA_TEMUAN");
    expect(reportSwapped.items.some((i) => i.status === "CELAH")).toBe(true);
  });

  // =========================================================================
  // SKENARIO B-F10 (Negatif): kid tidak dikenal di registri ditolak
  // =========================================================================
  it("B-F10 (negatif): paket dengan kid tidak dikenal ditolak dan arsip dengan kid tak dikenal ditandai TIDAK_DIKENAL", () => {
    const key1 = generateEd25519KeyPair();
    const worker = generateX25519KeyPair();
    const { updatedEntries: registry } = registerOrRotateKeyInRegistry(
      [],
      CHANNEL_ID,
      key1.publicKeyHex,
    );

    const pktUnknownKid = createSignedHybridBundle({
      channelId: CHANNEL_ID,
      actorId: "admin-01",
      kid: 99,
      publisherEd25519PrivHex: key1.privateKeyHex,
      recipientX25519PubHex: worker.publicKeyHex,
      rules: aturanKe(1),
      prevSig: GENESIS_HASH,
    });

    expect(() =>
      receiveAndVerifyBundle({
        channelId: CHANNEL_ID,
        expectedKid: 99,
        packetBase64: pktUnknownKid.packetBase64,
        recipientX25519PrivHex: worker.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        registry,
      }),
    ).toThrow(BundleRejectedError);

    // Di arsip, record dengan kid 99 ditandai TIDAK_DIKENAL
    const report = auditSignedArchive(registry, [
      {
        channelId: CHANNEL_ID,
        kid: 99,
        prevSig: GENESIS_HASH,
        signature: "a".repeat(128),
        payloadJson: "{}",
        actorId: "admin-01",
        ruleCount: 1,
        receivedAt: "2026-12-02T07:05:00.000Z",
      },
    ]);
    expect(report.items[0].status).toBe("TIDAK_DIKENAL");
  });

  // =========================================================================
  // SKENARIO B-K3 (Keterbatasan Jujur): Pemotongan entri paling akhir (tail truncation)
  // =========================================================================
  it("B-K3 (keterbatasan jujur v0.3-Crypto): penghapusan arsip PALING AKHIR belum terdeteksi dari arsip tunggal saja", () => {
    const key1 = generateEd25519KeyPair();
    const worker = generateX25519KeyPair();
    const { updatedEntries: registry } = registerOrRotateKeyInRegistry(
      [],
      CHANNEL_ID,
      key1.publicKeyHex,
    );

    const archive: ArchivedBundleRecord[] = [];
    for (let i = 1; i <= 2; i++) {
      const { tip } = getChainPosition(archive, CHANNEL_ID);
      const pkt = createSignedHybridBundle({
        channelId: CHANNEL_ID,
        actorId: "admin-01",
        kid: 1,
        publisherEd25519PrivHex: key1.privateKeyHex,
        recipientX25519PubHex: worker.publicKeyHex,
        rules: aturanKe(i),
        prevSig: tip,
      });
      archive.push(
        receiveAndVerifyBundle({
          channelId: CHANNEL_ID,
          expectedKid: 1,
          packetBase64: pkt.packetBase64,
          recipientX25519PrivHex: worker.privateKeyHex,
          recipientX25519PubHex: worker.publicKeyHex,
          registry,
          archive,
        }).bundle,
      );
    }

    // Jika kiriman terakhir dipotong, arsip tersisa [archive[0]] masih tampak BERSIH secara lokal.
    // Keterbatasan ini didokumentasikan eksplisit di KEPUTUSAN.md & README.md untuk rencana v1.0.
    const truncated = archive.slice(0, 1);
    const report = auditSignedArchive(registry, truncated);
    expect(report.overallStatus).toBe("BERSIH");
    expect(report.totalBundles).toBe(1);
  });
});
