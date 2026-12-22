/**
 * Alur Utama Kriptografi Kunci Publik (Bagian A) & Mesin Audit Arsip Tahan Manipulasi (Bagian B).
 *
 * Alur Utama (Sign-then-Encrypt):
 *   [Publisher / Piloty App]
 *     1. Validasi & kanonisasi daftar ModerationRule nyata
 *     2. Tanda tangani secara berantai (Ed25519, prevSig -> signature)
 *     3. Bungkus hibrida (X25519 ephemeral + HKDF-SHA256 + AES-256-GCM + AAD) untuk kunci publik penerima
 *        ↓ (paket biner base64)
 *   [Verifier / Moderation Worker]
 *     1. Buka enkripsi hibrida memakai kunci privat X25519 penerima & AAD yang diharapkan
 *     2. Validasi struktur & kesesuaian channelId / kid pada isi terdekripsi (terbuka != tepercaya)
 *     3. Periksa sambungan rantai lintas kiriman (anti-replay & deteksi kiriman hilang/melompat)
 *     4. Periksa status kunci di registri berversi (hanya status "active" diterima untuk paket baru)
 *     5. Verifikasi tanda tangan Ed25519 dengan kunci publik dari registri
 *     6. Catat dengan jam server (receivedAt) agar penyerang tidak dapat memundurkan waktu
 */

import {
  BundleRejectedError,
  CRYPTO_PROTOCOL_VERSION,
  CryptoAuthenticationError,
  CryptoValidationError,
  GENESIS_HASH,
  KeyRegistryError,
  buildBundleAad,
  canonicalizeJson,
  normalizeRuleList,
  validateActorId,
  validateChannelId,
  validateIsoTimestamp,
  validateKid,
  validateMutationAction,
  validatePrevSig,
  validateSignatureHex,
  type BundleMutationAction,
  type CanonicalBundlePayload,
  type RuleSnapshot,
} from "./canonical";
import { openHybridPacket, sealHybridPacket } from "./hybrid";
import { findKeyEntry, type RegistryKeyEntry } from "./keys";
import { signChainedPayload, verifyChainedPayload } from "./signing";

export interface ExportBundleInput {
  channelId: string;
  actorId: string;
  kid: number;
  publisherEd25519PrivHex: string;
  recipientX25519PubHex: string;
  rules: RuleSnapshot[];
  prevSig?: string;
  exportedAt?: string;
  mutationAction?: BundleMutationAction;
}

export interface ExportBundleResult {
  channelId: string;
  kid: number;
  prevSig: string;
  signature: string;
  ruleCount: number;
  exportedAt: string;
  packetBase64: string;
  packetBytes: number;
}

export interface ArchivedBundleRecord {
  id?: number;
  channelId: string;
  kid: number;
  prevSig: string;
  signature: string;
  payloadJson: string;
  actorId: string;
  ruleCount: number;
  receivedAt: string; // Wajib jam server saat diterima
}

export interface VerifyBundleInput {
  channelId: string;
  expectedKid: number;
  packetBase64: string;
  recipientX25519PrivHex: string;
  recipientX25519PubHex: string;
  registry: readonly RegistryKeyEntry[];
  archive?: readonly ArchivedBundleRecord[];
  receivedAt?: string; // Jam server (default: now)
}

export interface VerifyBundleResult {
  status: "DITERIMA";
  bundle: ArchivedBundleRecord;
  payload: CanonicalBundlePayload;
}

export type AuditItemStatus =
  | "SAH"
  | "RUSAK"
  | "CELAH"
  | "MENCURIGAKAN"
  | "TIDAK_DIKENAL";

export interface AuditItem {
  sequence: number;
  bundleId?: number;
  channelId: string;
  kid: number;
  status: AuditItemStatus;
  detail: string;
  receivedAt: string;
  ruleCount: number;
}

export interface AuditReport {
  overallStatus: "BERSIH" | "ADA_TEMUAN";
  totalBundles: number;
  validCount: number;
  findingsCount: number;
  items: AuditItem[];
}

/**
 * Menghitung posisi ujung rantai (tip) terakhir dan seluruh prevSig yang sudah pernah diterima
 * untuk suatu kanal pada arsip server.
 */
export function getChainPosition(
  archive: readonly ArchivedBundleRecord[],
  channelId: string,
): { tip: string; seenPrevSigs: Set<string> } {
  const validChannel = validateChannelId(channelId);
  const owned = archive.filter((b) => b.channelId === validChannel);
  const tip = owned.length > 0 ? owned[owned.length - 1].signature : GENESIS_HASH;
  const seenPrevSigs = new Set(owned.map((b) => b.prevSig));
  return { tip, seenPrevSigs };
}

/**
 * Sisi Pengirim (Publisher / Aplikasi Piloty):
 * Menandatangani snapshot ModerationRule secara berantai (Ed25519) lalu membungkusnya
 * dengan enkripsi hibrida (X25519 + HKDF-SHA256 + AES-256-GCM + AAD).
 */
export function createSignedHybridBundle(input: ExportBundleInput): ExportBundleResult {
  const channelId = validateChannelId(input.channelId);
  const actorId = validateActorId(input.actorId);
  const kid = validateKid(input.kid);
  const prevSig = validatePrevSig(input.prevSig ?? GENESIS_HASH);
  const exportedAt = validateIsoTimestamp(
    input.exportedAt ?? new Date().toISOString(),
    "exportedAt",
  );
  const mutationAction = validateMutationAction(input.mutationAction);
  const rules = normalizeRuleList(input.rules, {
    allowEmpty: mutationAction === "DELETE",
  });

  const payload: CanonicalBundlePayload = {
    version: CRYPTO_PROTOCOL_VERSION,
    channelId,
    actorId,
    kid,
    prevSig,
    exportedAt,
    ...(mutationAction ? { mutationAction } : {}),
    rules,
  };

  // 1. Kanonisasi & Tanda Tangan Berantai Ed25519
  const canonicalPayloadBytes = canonicalizeJson(payload);
  const signature = signChainedPayload(
    input.publisherEd25519PrivHex,
    canonicalPayloadBytes,
    prevSig,
  );

  // 2. Bungkus (payload + signature) dengan Enkripsi Hibrida + AAD Context Binding
  const innerEnvelope = canonicalizeJson({
    payload,
    signature,
  });
  const aad = buildBundleAad(channelId, kid);
  const packetBuf = sealHybridPacket(input.recipientX25519PubHex, innerEnvelope, aad);

  return {
    channelId,
    kid,
    prevSig,
    signature,
    ruleCount: rules.length,
    exportedAt,
    packetBase64: packetBuf.toString("base64"),
    packetBytes: packetBuf.length,
  };
}

/**
 * Sisi Penerima (Verifier / Moderation Worker):
 * Membuka enkripsi hibrida, memvalidasi isi, memeriksa sambungan rantai (anti-replay),
 * memeriksa status kunci aktif di registri, lalu memverifikasi tanda tangan Ed25519.
 */
export function receiveAndVerifyBundle(input: VerifyBundleInput): VerifyBundleResult {
  const channelId = validateChannelId(input.channelId);
  const expectedKid = validateKid(input.expectedKid);
  const receivedAt = validateIsoTimestamp(
    input.receivedAt ?? new Date().toISOString(),
    "receivedAt",
  );

  if (typeof input.packetBase64 !== "string" || input.packetBase64.trim().length === 0) {
    throw new BundleRejectedError("Paket base64 kosong atau tidak valid.");
  }

  let packetBuf: Buffer;
  try {
    packetBuf = Buffer.from(input.packetBase64.trim(), "base64");
    if (packetBuf.length === 0) throw new Error("empty");
  } catch {
    throw new BundleRejectedError("Pengodean base64 paket rusak.");
  }

  // 1. Buka paket hibrida dengan kunci privat X25519 penerima & AAD yang diharapkan
  const aad = buildBundleAad(channelId, expectedKid);
  let plaintextBytes: Buffer;
  try {
    plaintextBytes = openHybridPacket(
      input.recipientX25519PrivHex,
      input.recipientX25519PubHex,
      packetBuf,
      aad,
    );
  } catch (err) {
    if (err instanceof CryptoAuthenticationError || err instanceof CryptoValidationError) {
      throw new BundleRejectedError(err.message);
    }
    throw new BundleRejectedError("Paket gagal dibuka (gagal tertutup).");
  }

  // 2. Terbuka belum tentu tepercaya: validasi ketat isi JSON terdekripsi
  let payload: CanonicalBundlePayload;
  let signature: string;
  try {
    const parsed = JSON.parse(plaintextBytes.toString("utf8")) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || !parsed.payload || typeof parsed.payload !== "object") {
      throw new Error("missing-payload");
    }
    const rawPayload = parsed.payload as Record<string, unknown>;
    if (rawPayload.version !== CRYPTO_PROTOCOL_VERSION) {
      throw new Error("version-mismatch");
    }

    const innerChannelId = validateChannelId(rawPayload.channelId);
    const innerKid = validateKid(rawPayload.kid);
    const actorId = validateActorId(rawPayload.actorId);
    const prevSig = validatePrevSig(rawPayload.prevSig);
    const exportedAt = validateIsoTimestamp(rawPayload.exportedAt, "exportedAt");
    const mutationAction = validateMutationAction(rawPayload.mutationAction);
    const rules = normalizeRuleList(rawPayload.rules, {
      allowEmpty: mutationAction === "DELETE",
    });
    signature = validateSignatureHex(parsed.signature);

    if (innerChannelId !== channelId) {
      throw new BundleRejectedError(
        `channelId di dalam paket ('${innerChannelId}') tidak cocok dengan kanal tujuan ('${channelId}').`,
      );
    }
    if (innerKid !== expectedKid) {
      throw new BundleRejectedError(
        `kid di dalam paket (${innerKid}) tidak cocok dengan expectedKid (${expectedKid}).`,
      );
    }

    payload = {
      version: CRYPTO_PROTOCOL_VERSION,
      channelId: innerChannelId,
      actorId,
      kid: innerKid,
      prevSig,
      exportedAt,
      ...(mutationAction ? { mutationAction } : {}),
      rules,
    };
  } catch (err) {
    if (err instanceof BundleRejectedError) throw err;
    throw new BundleRejectedError("Isi paket terdekripsi rusak atau melanggar skema.");
  }

  // 3. Periksa sambungan rantai lintas kiriman (anti-replay & deteksi paket melompat/hilang)
  const { tip, seenPrevSigs } = getChainPosition(input.archive ?? [], channelId);
  if (payload.prevSig !== tip) {
    if (seenPrevSigs.has(payload.prevSig)) {
      throw new BundleRejectedError(
        "Kiriman ulang (replay): paket dengan prevSig ini sudah pernah diterima.",
      );
    }
    throw new BundleRejectedError(
      "Bukan kelanjutan rantai: ada paket hilang atau urutan kiriman berubah.",
    );
  }

  // 4. Periksa registri kunci berversi: paket baru HANYA boleh memakai kunci berstatus "active"
  let keyEntry: RegistryKeyEntry;
  try {
    keyEntry = findKeyEntry(input.registry, channelId, payload.kid);
  } catch (err) {
    if (err instanceof KeyRegistryError) {
      throw new BundleRejectedError(err.message);
    }
    throw new BundleRejectedError("Kunci tidak ditemukan pada registri.");
  }

  if (keyEntry.status !== "active") {
    throw new BundleRejectedError(
      `Kunci kid ${payload.kid} berstatus '${keyEntry.status}' dan tidak diizinkan menandatangani paket baru.`,
    );
  }

  // 5. Verifikasi tanda tangan digital Ed25519 (enkripsi saja TIDAK membuktikan pengirim!)
  const canonicalPayloadBytes = canonicalizeJson(payload);
  const sigValid = verifyChainedPayload(
    keyEntry.publicKeyHex,
    canonicalPayloadBytes,
    signature,
    payload.prevSig,
  );
  if (!sigValid) {
    throw new BundleRejectedError(
      "Tanda tangan digital Ed25519 tidak sah: pengirim palsu atau isi diubah.",
    );
  }

  const bundle: ArchivedBundleRecord = {
    channelId,
    kid: payload.kid,
    prevSig: payload.prevSig,
    signature,
    payloadJson: canonicalPayloadBytes.toString("utf8"),
    actorId: payload.actorId,
    ruleCount: payload.rules.length,
    receivedAt,
  };

  return {
    status: "DITERIMA",
    bundle,
    payload,
  };
}

/**
 * Fitur Tugas 3 Bagian B:
 * Mengaudit arsip paket moderasi terhadap registri kunci berversi.
 * Mendeteksi:
 * - CELAH        : entri dihapus dari tengah arsip atau urutan ditukar (prevSig != ujung sebelumnya)
 * - TIDAK_DIKENAL: kid tidak terdaftar pada registri
 * - RUSAK        : isi payload atau tanda tangan Ed25519 dimodifikasi
 * - MENCURIGAKAN : ditandatangani kunci berstatus "compromised" pada/setelah `revokedSince` (berdasarkan JAM SERVER `receivedAt`)
 * - SAH          : utuh, tersambung, dan terverifikasi (termasuk arsip lama dengan kunci "deactivated" pasca rotasi)
 */
export function auditSignedArchive(
  registry: readonly RegistryKeyEntry[],
  archive: readonly ArchivedBundleRecord[],
): AuditReport {
  const items: AuditItem[] = [];
  const tipByChannel = new Map<string, string>();
  const seqByChannel = new Map<string, number>();

  for (const record of archive) {
    const channelId = record.channelId;
    const seq = (seqByChannel.get(channelId) ?? 0) + 1;
    seqByChannel.set(channelId, seq);

    const expectedPrev = tipByChannel.get(channelId) ?? GENESIS_HASH;
    if (record.prevSig !== expectedPrev) {
      items.push({
        sequence: seq,
        bundleId: record.id,
        channelId,
        kid: record.kid,
        status: "CELAH",
        detail: "Rantai tanda tangan terputus: ada arsip dihapus atau urutan diubah.",
        receivedAt: record.receivedAt,
        ruleCount: record.ruleCount,
      });
    }

    // Periksa kunci di registri berversi
    let keyEntry: RegistryKeyEntry;
    try {
      keyEntry = findKeyEntry(registry, channelId, record.kid);
    } catch (err) {
      items.push({
        sequence: seq,
        bundleId: record.id,
        channelId,
        kid: record.kid,
        status: "TIDAK_DIKENAL",
        detail: err instanceof Error ? err.message : "Kunci tidak dikenal di registri.",
        receivedAt: record.receivedAt,
        ruleCount: record.ruleCount,
      });
      tipByChannel.set(channelId, record.signature);
      continue;
    }

    // Verifikasi tanda tangan Ed25519 atas payloadJson kanonis + prevSig
    let sigOk = false;
    try {
      const parsedPayload = JSON.parse(record.payloadJson) as unknown;
      const canonicalBytes = canonicalizeJson(parsedPayload);
      sigOk = verifyChainedPayload(
        keyEntry.publicKeyHex,
        canonicalBytes,
        record.signature,
        record.prevSig,
      );
    } catch {
      sigOk = false;
    }

    if (!sigOk) {
      items.push({
        sequence: seq,
        bundleId: record.id,
        channelId,
        kid: record.kid,
        status: "RUSAK",
        detail: "Verifikasi tanda tangan Ed25519 gagal: isi arsip atau tanda tangan telah dimodifikasi.",
        receivedAt: record.receivedAt,
        ruleCount: record.ruleCount,
      });
    } else if (
      keyEntry.status === "compromised" &&
      keyEntry.revokedSince !== null &&
      Date.parse(record.receivedAt) >= Date.parse(keyEntry.revokedSince)
    ) {
      items.push({
        sequence: seq,
        bundleId: record.id,
        channelId,
        kid: record.kid,
        status: "MENCURIGAKAN",
        detail: `Diterima (${record.receivedAt}) pada/setelah kunci kid ${record.kid} dicabut (${keyEntry.revokedSince}).`,
        receivedAt: record.receivedAt,
        ruleCount: record.ruleCount,
      });
    } else {
      const suffix =
        keyEntry.status === "deactivated"
          ? " (kunci nonaktif pasca-rotasi, arsip historis tetap valid)"
          : "";
      items.push({
        sequence: seq,
        bundleId: record.id,
        channelId,
        kid: record.kid,
        status: "SAH",
        detail: `${record.ruleCount} aturan terverifikasi utuh dengan kid ${record.kid}${suffix}.`,
        receivedAt: record.receivedAt,
        ruleCount: record.ruleCount,
      });
    }

    tipByChannel.set(channelId, record.signature);
  }

  const validCount = items.filter((i) => i.status === "SAH").length;
  const findingsCount = items.filter((i) => i.status !== "SAH").length;

  return {
    overallStatus: findingsCount === 0 ? "BERSIH" : "ADA_TEMUAN",
    totalBundles: archive.length,
    validCount,
    findingsCount,
    items,
  };
}
