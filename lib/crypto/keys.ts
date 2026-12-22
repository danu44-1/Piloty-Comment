/**
 * Manajemen kunci kriptografi (Pembangkitan CSPRNG, HKDF Key Separation,
 * serialisasi RFC 8410, pemuatan aman di luar repositori, dan Registri Kunci Berversi NIST SP 800-57).
 *
 * Pustaka: node:crypto bawaan Node.js (OpenSSL 3) — tanpa algoritma buatan sendiri.
 * Standar: NIST SP 800-57 Part 1 Rev. 5, RFC 8032 (Ed25519), RFC 7748 (X25519), RFC 5869 (HKDF), RFC 8410.
 */

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  type KeyObject,
} from "node:crypto";
import fs from "node:fs";
import {
  CryptoValidationError,
  KeyRegistryError,
  validateChannelId,
  validateHex32Bytes,
  validateIsoTimestamp,
  validateKid,
} from "./canonical";

// Header ASN.1 DER standar RFC 8410 untuk kunci mentah 32 byte
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const X25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b656e04220420", "hex");
const X25519_SPKI_PREFIX = Buffer.from("302a300506032b656e032100", "hex");

const ALL_ZERO_32B = "0".repeat(64);

export type KeyStatus = "active" | "deactivated" | "compromised";

export interface KeyPairMaterial {
  algorithm: "Ed25519" | "X25519";
  privateKeyHex: string; // 32 byte raw seed/scalar (RAHASIA — jangan pernah di-commit/log)
  publicKeyHex: string; // 32 byte raw public key (boleh disimpan di registri)
  fingerprint: string; // SHA-256 fingerprint 16 byte pertama (verifikasi out-of-band)
}

export interface RegistryKeyEntry {
  channelId: string;
  kid: number;
  algorithm: "Ed25519";
  publicKeyHex: string;
  status: KeyStatus;
  revokedSince: string | null;
  createdAt: string;
}

export function computeKeyFingerprint(publicKeyHex: string): string {
  const validHex = validateHex32Bytes(publicKeyHex, "Kunci publik");
  const digest = createHash("sha256")
    .update(Buffer.from(validHex, "hex"))
    .digest("hex")
    .slice(0, 32)
    .toUpperCase();
  return digest.match(/.{1,2}/g)?.join(":") ?? digest;
}

export function ed25519PrivateKeyFromHex(seedHex: string): KeyObject {
  const validHex = validateHex32Bytes(seedHex, "Kunci privat Ed25519");
  const der = Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(validHex, "hex")]);
  return createPrivateKey({ key: der, format: "der", type: "pkcs8" });
}

export function ed25519PublicKeyFromHex(publicKeyHex: string): KeyObject {
  const validHex = validateHex32Bytes(publicKeyHex, "Kunci publik Ed25519");
  const der = Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(validHex, "hex")]);
  return createPublicKey({ key: der, format: "der", type: "spki" });
}

export function x25519PrivateKeyFromHex(privateKeyHex: string): KeyObject {
  const validHex = validateHex32Bytes(privateKeyHex, "Kunci privat X25519");
  const der = Buffer.concat([X25519_PKCS8_PREFIX, Buffer.from(validHex, "hex")]);
  return createPrivateKey({ key: der, format: "der", type: "pkcs8" });
}

export function x25519PublicKeyFromHex(publicKeyHex: string): KeyObject {
  const validHex = validateHex32Bytes(publicKeyHex, "Kunci publik X25519");
  // RFC 7748: tolak titik bernilai nol (low-order point)
  if (validHex === ALL_ZERO_32B) {
    throw new CryptoValidationError(
      "Kunci publik X25519 tidak valid (titik nol / low-order point ditolak).",
    );
  }
  const der = Buffer.concat([X25519_SPKI_PREFIX, Buffer.from(validHex, "hex")]);
  return createPublicKey({ key: der, format: "der", type: "spki" });
}

function extractRawKeyFromDer(der: Buffer, expectedPrefix: Buffer, label: string): string {
  if (
    der.length !== expectedPrefix.length + 32 ||
    !der.subarray(0, expectedPrefix.length).equals(expectedPrefix)
  ) {
    throw new CryptoValidationError(`Format DER ${label} tidak sesuai RFC 8410.`);
  }
  return der.subarray(expectedPrefix.length).toString("hex");
}

/**
 * Membangkitkan pasangan kunci Ed25519 segar menggunakan CSPRNG OS (Node.js OpenSSL).
 */
export function generateEd25519KeyPair(): KeyPairMaterial {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const privDer = privateKey.export({ format: "der", type: "pkcs8" });
  const pubDer = publicKey.export({ format: "der", type: "spki" });

  const privateKeyHex = extractRawKeyFromDer(privDer, ED25519_PKCS8_PREFIX, "Ed25519 privat");
  const publicKeyHex = extractRawKeyFromDer(pubDer, ED25519_SPKI_PREFIX, "Ed25519 publik");

  return {
    algorithm: "Ed25519",
    privateKeyHex,
    publicKeyHex,
    fingerprint: computeKeyFingerprint(publicKeyHex),
  };
}

/**
 * Membangkitkan pasangan kunci X25519 segar menggunakan CSPRNG OS (Node.js OpenSSL).
 */
export function generateX25519KeyPair(): KeyPairMaterial {
  const { privateKey, publicKey } = generateKeyPairSync("x25519");
  const privDer = privateKey.export({ format: "der", type: "pkcs8" });
  const pubDer = publicKey.export({ format: "der", type: "spki" });

  const privateKeyHex = extractRawKeyFromDer(privDer, X25519_PKCS8_PREFIX, "X25519 privat");
  const publicKeyHex = extractRawKeyFromDer(pubDer, X25519_SPKI_PREFIX, "X25519 publik");

  return {
    algorithm: "X25519",
    privateKeyHex,
    publicKeyHex,
    fingerprint: computeKeyFingerprint(publicKeyHex),
  };
}

/**
 * Membangkitkan kunci induk 256-bit (32 byte) via CSPRNG.
 */
export function generateMasterKeyHex(): string {
  return randomBytes(32).toString("hex");
}

/**
 * Prinsip "Satu Kunci, Satu Tujuan" (HKDF-SHA256 RFC 5869):
 * Menurunkan pasangan kunci Ed25519 deterministik dari kunci induk + konteks tujuan.
 */
export function deriveEd25519KeyPairFromMaster(
  masterKeyHex: string,
  purpose: string,
): KeyPairMaterial {
  const validMaster = validateHex32Bytes(masterKeyHex, "Kunci induk");
  if (!purpose || purpose.trim().length === 0) {
    throw new CryptoValidationError("Konteks tujuan HKDF tidak boleh kosong.");
  }
  const seed = Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(validMaster, "hex"),
      Buffer.alloc(0),
      Buffer.from(`piloty:ed25519:${purpose.trim()}`, "utf8"),
      32,
    ),
  );
  const privateKeyHex = seed.toString("hex");
  const privObj = ed25519PrivateKeyFromHex(privateKeyHex);
  const pubObj = createPublicKey(privObj);
  const pubDer = pubObj.export({ format: "der", type: "spki" });
  const publicKeyHex = extractRawKeyFromDer(pubDer, ED25519_SPKI_PREFIX, "Ed25519 publik");

  return {
    algorithm: "Ed25519",
    privateKeyHex,
    publicKeyHex,
    fingerprint: computeKeyFingerprint(publicKeyHex),
  };
}

/**
 * Prinsip "Satu Kunci, Satu Tujuan" (HKDF-SHA256 RFC 5869):
 * Menurunkan pasangan kunci X25519 deterministik dari kunci induk + konteks tujuan.
 */
export function deriveX25519KeyPairFromMaster(
  masterKeyHex: string,
  purpose: string,
): KeyPairMaterial {
  const validMaster = validateHex32Bytes(masterKeyHex, "Kunci induk");
  if (!purpose || purpose.trim().length === 0) {
    throw new CryptoValidationError("Konteks tujuan HKDF tidak boleh kosong.");
  }
  const scalar = Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(validMaster, "hex"),
      Buffer.alloc(0),
      Buffer.from(`piloty:x25519:${purpose.trim()}`, "utf8"),
      32,
    ),
  );
  const privateKeyHex = scalar.toString("hex");
  const privObj = x25519PrivateKeyFromHex(privateKeyHex);
  const pubObj = createPublicKey(privObj);
  const pubDer = pubObj.export({ format: "der", type: "spki" });
  const publicKeyHex = extractRawKeyFromDer(pubDer, X25519_SPKI_PREFIX, "X25519 publik");

  return {
    algorithm: "X25519",
    privateKeyHex,
    publicKeyHex,
    fingerprint: computeKeyFingerprint(publicKeyHex),
  };
}

/**
 * Memuat kunci privat dari variabel lingkungan atau Docker Compose secret (/run/secrets/*).
 * Tidak pernah memuat atau menyimpan nilai kunci privat di dalam repositori.
 */
export function loadSecretHexFromEnvOrFile(
  envVarName: string,
  dockerSecretPath?: string,
): string | null {
  const fromEnv = process.env[envVarName]?.trim();
  if (fromEnv) {
    return validateHex32Bytes(fromEnv, envVarName);
  }
  if (dockerSecretPath && fs.existsSync(dockerSecretPath)) {
    const content = fs.readFileSync(dockerSecretPath, "utf8").trim();
    if (content) {
      return validateHex32Bytes(content, dockerSecretPath);
    }
  }
  return null;
}

// ============================================================================
// Manajemen Siklus Hidup Kunci Berversi (NIST SP 800-57 — Tugas 3 Bagian B)
// ============================================================================

export function findKeyEntry(
  entries: readonly RegistryKeyEntry[],
  channelId: string,
  kid: number,
): RegistryKeyEntry {
  const validChannel = validateChannelId(channelId);
  const validKid = validateKid(kid);

  const channelKeys = entries.filter((e) => e.channelId === validChannel);
  if (channelKeys.length === 0) {
    throw new KeyRegistryError(`Kanal '${validChannel}' belum terdaftar di registri kunci.`);
  }
  const found = channelKeys.find((e) => e.kid === validKid);
  if (!found) {
    throw new KeyRegistryError(`Kunci kid ${validKid} untuk kanal '${validChannel}' tidak dikenal.`);
  }
  return found;
}

export function findActiveKeyEntry(
  entries: readonly RegistryKeyEntry[],
  channelId: string,
): RegistryKeyEntry {
  const validChannel = validateChannelId(channelId);
  const active = entries.find((e) => e.channelId === validChannel && e.status === "active");
  if (!active) {
    throw new KeyRegistryError(`Tidak ada kunci aktif untuk kanal '${validChannel}'.`);
  }
  return active;
}

/**
 * Mendaftarkan kunci pertama atau merotasi kunci aktif suatu kanal:
 * - Kunci berstatus "active" sebelumnya dipindahkan ke "deactivated" (tetap untuk verifikasi arsip lama).
 * - Kunci publik baru ditambahkan sebagai kid = max + 1 dengan status "active".
 */
export function registerOrRotateKeyInRegistry(
  entries: readonly RegistryKeyEntry[],
  channelId: string,
  newPublicKeyHex: string,
  nowIso: string = new Date().toISOString(),
): { updatedEntries: RegistryKeyEntry[]; newEntry: RegistryKeyEntry } {
  const validChannel = validateChannelId(channelId);
  const validPub = validateHex32Bytes(newPublicKeyHex, "Kunci publik Ed25519 baru");
  const validNow = validateIsoTimestamp(nowIso, "nowIso");

  // Validasi bahwa bytes kunci publik benar-benar dapat diurai OpenSSL
  ed25519PublicKeyFromHex(validPub);

  let maxKid = 0;
  const updatedEntries = entries.map((entry) => {
    if (entry.channelId !== validChannel) return { ...entry };
    if (entry.kid > maxKid) maxKid = entry.kid;
    if (entry.status === "active") {
      return { ...entry, status: "deactivated" as const };
    }
    return { ...entry };
  });

  const newEntry: RegistryKeyEntry = {
    channelId: validChannel,
    kid: maxKid + 1,
    algorithm: "Ed25519",
    publicKeyHex: validPub,
    status: "active",
    revokedSince: null,
    createdAt: validNow,
  };

  updatedEntries.push(newEntry);
  return { updatedEntries, newEntry };
}

/**
 * Mencabut kunci yang dicurigai bocor (status -> "compromised") sejak waktu dugaan kebocoran.
 * Kunci yang sudah dicabut tidak boleh menandatangani paket baru, dan arsip yang diterima
 * pada/setelah `revokedSince` akan ditandai MENCURIGAKAN saat audit.
 */
export function revokeKeyInRegistry(
  entries: readonly RegistryKeyEntry[],
  channelId: string,
  kid: number,
  revokedSinceIso: string,
): { updatedEntries: RegistryKeyEntry[]; revokedEntry: RegistryKeyEntry } {
  const validChannel = validateChannelId(channelId);
  const validKid = validateKid(kid);
  const validSince = validateIsoTimestamp(revokedSinceIso, "revokedSince");

  // Pastikan entri ada (gagal tertutup jika tidak dikenal)
  findKeyEntry(entries, validChannel, validKid);

  let revokedEntry: RegistryKeyEntry | null = null;
  const updatedEntries = entries.map((entry) => {
    if (entry.channelId === validChannel && entry.kid === validKid) {
      revokedEntry = {
        ...entry,
        status: "compromised",
        revokedSince: validSince,
      };
      return revokedEntry;
    }
    return { ...entry };
  });

  return { updatedEntries, revokedEntry: revokedEntry! };
}
