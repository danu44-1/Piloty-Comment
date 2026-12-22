/**
 * Lapisan Layanan Kriptografi Terintegrasi Aplikasi (PostgreSQL + Prisma + Runtime Keystore).
 *
 * Catatan Keamanan:
 * - TIDAK pernah menggunakan `"use cache"` agar rotasi dan pencabutan kunci berlaku seketika.
 * - Kunci privat TIDAK pernah disimpan di PostgreSQL, repositori Git, respons API, maupun log.
 *   Kunci privat dimuat dari environment variable / Docker secret (/run/secrets/*) atau dibangkitkan
 *   secara efemeral di memori runtime saat pengembangan lokal.
 * - Kunci publik berversi (CryptoKeyRecord) dan arsip bertanda tangan (SignedRuleBundle) disimpan
 *   secara persisten di PostgreSQL (kompatibel dengan kontainer Docker `read_only: true`).
 */

import "server-only";
import { createPublicKey } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { prisma } from "@/lib/db/prisma";
import {
  GENESIS_HASH,
  validateChannelId,
  validateIsoTimestamp,
  validateKid,
  type BundleMutationAction,
  type RuleSnapshot,
} from "./canonical";
import {
  auditSignedArchive,
  createSignedHybridBundle,
  getChainPosition,
  receiveAndVerifyBundle,
  type ArchivedBundleRecord,
  type AuditReport,
  type ExportBundleResult,
  type VerifyBundleResult,
} from "./bundle-flow";
import {
  computeKeyFingerprint,
  ed25519PrivateKeyFromHex,
  generateEd25519KeyPair,
  generateX25519KeyPair,
  loadSecretHexFromEnvOrFile,
  x25519PrivateKeyFromHex,
  type KeyStatus,
  type RegistryKeyEntry,
} from "./keys";

export const DEFAULT_CHANNEL_ID = "UC_piloty_main";

interface WorkerKeyState {
  privateKeyHex: string;
  publicKeyHex: string;
  fingerprint: string;
}

interface CryptoRuntimeStore {
  signingPrivateKeys: Map<string, string>; // key: `${channelId}:${kid}` -> privateKeyHex
  workerX25519: WorkerKeyState | null;
}

interface LocalKeystoreDiskFormat {
  workerX25519PrivateKeyHex?: string;
  signingPrivateKeys?: Record<string, string>;
}

// Singleton globalThis (serupa lib/db/prisma.ts) agar seluruh chunk Route Handler
// dan Server Component di Next.js Turbopack berbagi pasangan kunci yang sama.
const globalForCrypto = globalThis as unknown as {
  __pilotyCryptoStore?: CryptoRuntimeStore;
};

const cryptoStore: CryptoRuntimeStore =
  globalForCrypto.__pilotyCryptoStore ??
  (globalForCrypto.__pilotyCryptoStore = {
    signingPrivateKeys: new Map<string, string>(),
    workerX25519: null,
  });

const runtimeSigningPrivateKeys = cryptoStore.signingPrivateKeys;

function isTestRuntime(): boolean {
  return process.env.NODE_ENV === "test" || process.env.VITEST === "true";
}

function getLocalKeystorePath(): string {
  return path.join(os.homedir(), ".piloty-crypto", "keystore.json");
}

function readLocalKeystore(): LocalKeystoreDiskFormat {
  if (isTestRuntime()) return {};
  try {
    const filePath = getLocalKeystorePath();
    if (!fs.existsSync(filePath)) return {};
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as LocalKeystoreDiskFormat;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalKeystore(updater: (current: LocalKeystoreDiskFormat) => LocalKeystoreDiskFormat): void {
  if (isTestRuntime()) return;
  try {
    const filePath = getLocalKeystorePath();
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const next = updater(readLocalKeystore());
    fs.writeFileSync(filePath, JSON.stringify(next, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Aman untuk kontainer Docker read_only: true (fallback ke memori globalThis / Docker secrets)
  }
}

function derivePublicHexFromPrivate(
  algorithm: "Ed25519" | "X25519",
  privateKeyHex: string,
): string {
  const priv =
    algorithm === "Ed25519"
      ? ed25519PrivateKeyFromHex(privateKeyHex)
      : x25519PrivateKeyFromHex(privateKeyHex);
  const spki = createPublicKey(priv).export({ format: "der", type: "spki" });
  return spki.subarray(spki.length - 32).toString("hex");
}

/**
 * Mengambil pasangan kunci X25519 penerima (Moderation Worker).
 * Prioritas pemuatan:
 *   1. globalThis (proses aktif)
 *   2. env PILOTY_WORKER_X25519_PRIVATE_KEY_HEX atau /run/secrets/piloty_worker_x25519_key
 *   3. berkas lokal di luar repositori (~/.piloty-crypto/keystore.json, mode 600)
 *   4. CSPRNG baru -> simpan ke globalThis & ~/.piloty-crypto/keystore.json
 */
export function getWorkerX25519KeyPair(): WorkerKeyState {
  if (cryptoStore.workerX25519) return cryptoStore.workerX25519;

  const envPriv = loadSecretHexFromEnvOrFile(
    "PILOTY_WORKER_X25519_PRIVATE_KEY_HEX",
    "/run/secrets/piloty_worker_x25519_key",
  );
  if (envPriv) {
    const publicKeyHex = derivePublicHexFromPrivate("X25519", envPriv);
    cryptoStore.workerX25519 = {
      privateKeyHex: envPriv,
      publicKeyHex,
      fingerprint: computeKeyFingerprint(publicKeyHex),
    };
    return cryptoStore.workerX25519;
  }

  const diskPriv = readLocalKeystore().workerX25519PrivateKeyHex;
  if (diskPriv && /^[0-9a-f]{64}$/i.test(diskPriv)) {
    const normalized = diskPriv.toLowerCase();
    const publicKeyHex = derivePublicHexFromPrivate("X25519", normalized);
    cryptoStore.workerX25519 = {
      privateKeyHex: normalized,
      publicKeyHex,
      fingerprint: computeKeyFingerprint(publicKeyHex),
    };
    return cryptoStore.workerX25519;
  }

  const generated = generateX25519KeyPair();
  cryptoStore.workerX25519 = {
    privateKeyHex: generated.privateKeyHex,
    publicKeyHex: generated.publicKeyHex,
    fingerprint: generated.fingerprint,
  };
  writeLocalKeystore((cur) => ({
    ...cur,
    workerX25519PrivateKeyHex: generated.privateKeyHex,
  }));
  return cryptoStore.workerX25519;
}

export function getWorkerPublicInfo() {
  const kp = getWorkerX25519KeyPair();
  return {
    algorithm: "X25519" as const,
    publicKeyHex: kp.publicKeyHex,
    fingerprint: kp.fingerprint,
  };
}

function toRegistryEntry(row: {
  channelId: string;
  kid: number;
  algorithm: string;
  publicKeyHex: string;
  status: string;
  revokedSince: Date | null;
  createdAt: Date;
}): RegistryKeyEntry {
  const status: KeyStatus =
    row.status === "compromised"
      ? "compromised"
      : row.status === "deactivated"
        ? "deactivated"
        : "active";
  return {
    channelId: row.channelId,
    kid: row.kid,
    algorithm: "Ed25519",
    publicKeyHex: row.publicKeyHex,
    status,
    revokedSince: row.revokedSince ? row.revokedSince.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function toArchivedBundle(row: {
  id: number;
  channelId: string;
  kid: number;
  prevSig: string;
  signature: string;
  payloadJson: string;
  actorId: string;
  ruleCount: number;
  receivedAt: Date;
}): ArchivedBundleRecord {
  return {
    id: row.id,
    channelId: row.channelId,
    kid: row.kid,
    prevSig: row.prevSig,
    signature: row.signature,
    payloadJson: row.payloadJson,
    actorId: row.actorId,
    ruleCount: row.ruleCount,
    receivedAt: row.receivedAt.toISOString(),
  };
}

export async function listRegistryKeys(channelId?: string) {
  const where = channelId ? { channelId: validateChannelId(channelId) } : {};
  const rows = await prisma.cryptoKeyRecord.findMany({
    where,
    orderBy: [{ channelId: "asc" }, { kid: "asc" }],
  });

  return rows.map((row) => ({
    ...toRegistryEntry(row),
    fingerprint: computeKeyFingerprint(row.publicKeyHex),
  }));
}

/**
 * Memastikan kanal memiliki kunci penandatanganan Ed25519 aktif di memori + registri DB.
 * Bila kunci aktif di DB tidak memiliki pasangan privat di memori (mis. setelah restart dev),
 * akan dilakukan rotasi aman ke kid baru agar tidak pernah membocorkan atau menyimpan kunci privat di DB.
 */
export async function ensureActiveSigningKey(channelId: string = DEFAULT_CHANNEL_ID): Promise<{
  entry: RegistryKeyEntry;
  privateKeyHex: string;
}> {
  const validChannel = validateChannelId(channelId);

  const activeRow = await prisma.cryptoKeyRecord.findFirst({
    where: { channelId: validChannel, status: "active" },
    orderBy: { kid: "desc" },
  });

  if (activeRow) {
    const cacheKey = `${validChannel}:${activeRow.kid}`;
    const cachedPriv = runtimeSigningPrivateKeys.get(cacheKey);
    if (cachedPriv) {
      return { entry: toRegistryEntry(activeRow), privateKeyHex: cachedPriv };
    }

    // Cek apakah cocok dengan kunci privat dari env/secret
    const envPriv = loadSecretHexFromEnvOrFile(
      "PILOTY_SIGNING_PRIVATE_KEY_HEX",
      "/run/secrets/piloty_signing_ed25519_key",
    );
    if (envPriv && derivePublicHexFromPrivate("Ed25519", envPriv) === activeRow.publicKeyHex) {
      runtimeSigningPrivateKeys.set(cacheKey, envPriv);
      return { entry: toRegistryEntry(activeRow), privateKeyHex: envPriv };
    }

    // Cek keystore lokal di luar repositori (~/.piloty-crypto/keystore.json)
    const diskPriv = readLocalKeystore().signingPrivateKeys?.[cacheKey];
    if (
      diskPriv &&
      /^[0-9a-f]{64}$/i.test(diskPriv) &&
      derivePublicHexFromPrivate("Ed25519", diskPriv.toLowerCase()) === activeRow.publicKeyHex
    ) {
      const normalized = diskPriv.toLowerCase();
      runtimeSigningPrivateKeys.set(cacheKey, normalized);
      return { entry: toRegistryEntry(activeRow), privateKeyHex: normalized };
    }
  }

  // Belum ada kunci aktif (atau kunci privat dev tidak tersedia di memori) -> daftarkan / rotasi aman
  const rotated = await rotateChannelSigningKey(validChannel);
  const priv = runtimeSigningPrivateKeys.get(`${validChannel}:${rotated.kid}`)!;
  return { entry: rotated, privateKeyHex: priv };
}

/**
 * Rotasi kunci Ed25519 kanal (NIST SP 800-57):
 * - Kunci aktif sebelumnya diubah ke `deactivated` (kunci publik tetap untuk audit arsip lama;
 *   kunci privat lama dihapus dari memori runtime -> pemusnahan / destruction).
 * - Kunci baru dibuat via CSPRNG dengan kid = max + 1 dan status `active`.
 */
export async function rotateChannelSigningKey(
  channelId: string = DEFAULT_CHANNEL_ID,
): Promise<RegistryKeyEntry & { fingerprint: string }> {
  const validChannel = validateChannelId(channelId);
  const generated = generateEd25519KeyPair();

  const deactivatedCacheKeys: string[] = [];
  const created = await prisma.$transaction(async (tx) => {
    const existing = await tx.cryptoKeyRecord.findMany({
      where: { channelId: validChannel },
      orderBy: { kid: "desc" },
    });

    // Hapus kunci privat lama dari memori runtime (pemusnahan pasca rotasi)
    for (const oldKey of existing) {
      if (oldKey.status === "active") {
        const oldCacheKey = `${validChannel}:${oldKey.kid}`;
        runtimeSigningPrivateKeys.delete(oldCacheKey);
        deactivatedCacheKeys.push(oldCacheKey);
      }
    }

    await tx.cryptoKeyRecord.updateMany({
      where: { channelId: validChannel, status: "active" },
      data: { status: "deactivated" },
    });

    const nextKid = (existing[0]?.kid ?? 0) + 1;
    return tx.cryptoKeyRecord.create({
      data: {
        channelId: validChannel,
        kid: nextKid,
        algorithm: "Ed25519",
        publicKeyHex: generated.publicKeyHex,
        status: "active",
        revokedSince: null,
      },
    });
  });

  const newCacheKey = `${validChannel}:${created.kid}`;
  runtimeSigningPrivateKeys.set(newCacheKey, generated.privateKeyHex);
  writeLocalKeystore((cur) => {
    const map = { ...(cur.signingPrivateKeys ?? {}) };
    for (const k of deactivatedCacheKeys) {
      delete map[k];
    }
    map[newCacheKey] = generated.privateKeyHex;
    return { ...cur, signingPrivateKeys: map };
  });

  return {
    ...toRegistryEntry(created),
    fingerprint: generated.fingerprint,
  };
}

/**
 * Pencabutan kunci yang dicurigai bocor (status -> "compromised" + revokedSince).
 * Sekaligus memusnahkan salinan kunci privat tersebut dari memori runtime.
 */
export async function revokeChannelSigningKey(
  channelId: string,
  kid: number,
  revokedSinceIso?: string,
): Promise<(RegistryKeyEntry & { fingerprint: string }) | null> {
  const validChannel = validateChannelId(channelId);
  const validKid = validateKid(kid);
  const validSince = validateIsoTimestamp(
    revokedSinceIso ?? new Date().toISOString(),
    "revokedSince",
  );

  const existing = await prisma.cryptoKeyRecord.findUnique({
    where: { channelId_kid: { channelId: validChannel, kid: validKid } },
  });
  if (!existing) return null;

  const revokedCacheKey = `${validChannel}:${validKid}`;
  runtimeSigningPrivateKeys.delete(revokedCacheKey);
  writeLocalKeystore((cur) => {
    const map = { ...(cur.signingPrivateKeys ?? {}) };
    delete map[revokedCacheKey];
    return { ...cur, signingPrivateKeys: map };
  });

  const updated = await prisma.cryptoKeyRecord.update({
    where: { channelId_kid: { channelId: validChannel, kid: validKid } },
    data: {
      status: "compromised",
      revokedSince: new Date(validSince),
    },
  });

  return {
    ...toRegistryEntry(updated),
    fingerprint: computeKeyFingerprint(updated.publicKeyHex),
  };
}

/**
 * Bagian A — Ekspor paket aturan moderasi nyata (Sign-then-Encrypt berantai).
 */
export async function exportSignedRuleBundleFromDb(params: {
  channelId: string;
  actorId: string;
  rules: RuleSnapshot[];
  recipientX25519PubHex?: string;
  mutationAction?: BundleMutationAction;
}): Promise<ExportBundleResult & { recipientFingerprint: string }> {
  const validChannel = validateChannelId(params.channelId);
  const { entry, privateKeyHex } = await ensureActiveSigningKey(validChannel);

  const archiveRows = await prisma.signedRuleBundle.findMany({
    where: { channelId: validChannel },
    orderBy: { id: "asc" },
  });
  const { tip } = getChainPosition(archiveRows.map(toArchivedBundle), validChannel);

  const workerPubHex = params.recipientX25519PubHex ?? getWorkerX25519KeyPair().publicKeyHex;
  const exported = createSignedHybridBundle({
    channelId: validChannel,
    actorId: params.actorId,
    kid: entry.kid,
    publisherEd25519PrivHex: privateKeyHex,
    recipientX25519PubHex: workerPubHex,
    rules: params.rules,
    prevSig: tip ?? GENESIS_HASH,
    mutationAction: params.mutationAction,
  });

  return {
    ...exported,
    recipientFingerprint: computeKeyFingerprint(workerPubHex),
  };
}

/**
 * Sinkronisasi kriptografi otomatis di belakang layar untuk alur menu Rules:
 * Setiap kali ModerationRule ditambah, diubah, atau dihapus pada Server Actions (/rules),
 * snapshot terbaru ditandatangani (Ed25519 berantai), dibungkus hibrida (X25519+HKDF+AES-256-GCM),
 * diverifikasi di sisi penerima (worker), dan diarsipkan dengan jam server.
 */
export async function syncRulesMutationInBackground(params: {
  actorId: string;
  mutationAction: "CREATE" | "UPDATE" | "DELETE";
  channelId?: string;
}): Promise<VerifyBundleResult & { archivedId: number | null }> {
  const validChannel = validateChannelId(params.channelId ?? DEFAULT_CHANNEL_ID);
  const rows = await prisma.moderationRule.findMany({
    orderBy: { code: "asc" },
    select: {
      code: true,
      title: true,
      description: true,
      category: true,
      enabled: true,
    },
  });

  const exported = await exportSignedRuleBundleFromDb({
    channelId: validChannel,
    actorId: params.actorId,
    rules: rows,
    mutationAction: params.mutationAction,
  });

  return verifyAndArchiveRuleBundleInDb({
    channelId: validChannel,
    expectedKid: exported.kid,
    packetBase64: exported.packetBase64,
    archive: true,
  });
}

/**
 * Ringkasan status sinkronisasi kriptografi publik (tanpa kunci privat) untuk strip status di /rules.
 */
export async function getChannelSyncSummary(channelId: string = DEFAULT_CHANNEL_ID) {
  const validChannel = validateChannelId(channelId);
  const { entry } = await ensureActiveSigningKey(validChannel);
  const [archivedCount, latest] = await Promise.all([
    prisma.signedRuleBundle.count({ where: { channelId: validChannel } }),
    prisma.signedRuleBundle.findFirst({
      where: { channelId: validChannel },
      orderBy: { id: "desc" },
      select: { receivedAt: true, kid: true, ruleCount: true },
    }),
  ]);

  return {
    channelId: validChannel,
    activeKid: entry.kid,
    activeKeyFingerprint: computeKeyFingerprint(entry.publicKeyHex),
    archivedCount,
    lastSyncedAt: latest ? latest.receivedAt.toISOString() : null,
  };
}

/**
 * Bagian A + B — Penerimaan & verifikasi paket hibrida di sisi Verifier/Worker,
 * dengan opsi penyimpanan ke arsip PostgreSQL (memakai jam server `receivedAt`).
 */
export async function verifyAndArchiveRuleBundleInDb(params: {
  channelId: string;
  expectedKid: number;
  packetBase64: string;
  archive?: boolean;
}): Promise<VerifyBundleResult & { archivedId: number | null }> {
  const validChannel = validateChannelId(params.channelId);
  const validKid = validateKid(params.expectedKid);

  const [keyRows, archiveRows] = await Promise.all([
    prisma.cryptoKeyRecord.findMany({
      where: { channelId: validChannel },
      orderBy: { kid: "asc" },
    }),
    prisma.signedRuleBundle.findMany({
      where: { channelId: validChannel },
      orderBy: { id: "asc" },
    }),
  ]);

  const worker = getWorkerX25519KeyPair();
  const verified = receiveAndVerifyBundle({
    channelId: validChannel,
    expectedKid: validKid,
    packetBase64: params.packetBase64,
    recipientX25519PrivHex: worker.privateKeyHex,
    recipientX25519PubHex: worker.publicKeyHex,
    registry: keyRows.map(toRegistryEntry),
    archive: archiveRows.map(toArchivedBundle),
    receivedAt: new Date().toISOString(),
  });

  let archivedId: number | null = null;
  if (params.archive !== false) {
    const saved = await prisma.signedRuleBundle.create({
      data: {
        channelId: verified.bundle.channelId,
        kid: verified.bundle.kid,
        prevSig: verified.bundle.prevSig,
        signature: verified.bundle.signature,
        payloadJson: verified.bundle.payloadJson,
        actorId: verified.bundle.actorId,
        ruleCount: verified.bundle.ruleCount,
        receivedAt: new Date(verified.bundle.receivedAt),
      },
    });
    archivedId = saved.id;
    verified.bundle.id = saved.id;
  }

  return { ...verified, archivedId };
}

/**
 * Bagian B — Menjalankan audit integritas & status kunci atas seluruh arsip di PostgreSQL.
 */
export async function runArchiveAuditFromDb(channelId?: string): Promise<AuditReport> {
  const where = channelId ? { channelId: validateChannelId(channelId) } : {};
  const [keyRows, archiveRows] = await Promise.all([
    prisma.cryptoKeyRecord.findMany({
      where,
      orderBy: [{ channelId: "asc" }, { kid: "asc" }],
    }),
    prisma.signedRuleBundle.findMany({
      where,
      orderBy: { id: "asc" },
    }),
  ]);

  return auditSignedArchive(
    keyRows.map(toRegistryEntry),
    archiveRows.map(toArchivedBundle),
  );
}
