/**
 * Enkripsi Hibrida (KEM + KDF + AEAD) & Kompatibilitas AEAD T1/T2:
 * - Kesepakatan kunci sementara: X25519 ephemeral (RFC 7748)
 * - Penurunan kunci: HKDF-SHA256 (RFC 5869) dengan konteks info mengikat epk || pk_recipient
 * - Enkripsi terautentikasi (AEAD): AES-256-GCM (NIST SP 800-38D), nonce 96-bit CSPRNG, tag 128-bit, AAD
 *
 * Format paket biner hibrida (overhead tepat 60 byte, mengikuti pola HPKE RFC 9180):
 *   epk (32 B) || nonce (12 B) || ciphertext (N B) || authTag (16 B)
 *
 * Seluruh operasi memakai primitif standar OpenSSL melalui node:crypto tanpa algoritma buatan sendiri.
 */

import {
  createCipheriv,
  createDecipheriv,
  diffieHellman,
  hkdfSync,
  pbkdf2Sync,
  randomBytes,
} from "node:crypto";
import {
  CryptoAuthenticationError,
  CryptoValidationError,
  validateHex32Bytes,
} from "./canonical";
import {
  generateX25519KeyPair,
  x25519PrivateKeyFromHex,
  x25519PublicKeyFromHex,
} from "./keys";

export const EPK_LENGTH_BYTES = 32;
export const NONCE_LENGTH_BYTES = 12; // 96 bit (NIST SP 800-38D)
export const TAG_LENGTH_BYTES = 16; // 128 bit GMAC tag
export const AES_KEY_LENGTH_BYTES = 32; // 256 bit
export const SALT_LENGTH_BYTES = 16; // 128 bit (T1/T2 PBKDF2 compatibility)
export const PBKDF2_ITERATIONS_T1 = 210_000; // Parameter T1 (AuthCrypto.ITERATIONS)

const HYBRID_INFO_PREFIX = Buffer.from("piloty-v0.3-hybrid|", "utf8");
const ZERO_SECRET = Buffer.alloc(32, 0);

/**
 * Menghitung rahasia bersama X25519 (RFC 7748) dengan penolakan titik bernilai nol.
 */
export function computeX25519SharedSecret(
  privateKeyHex: string,
  peerPublicKeyHex: string,
): Buffer {
  const privKey = x25519PrivateKeyFromHex(privateKeyHex);
  const peerPubKey = x25519PublicKeyFromHex(peerPublicKeyHex);
  const shared = diffieHellman({ privateKey: privKey, publicKey: peerPubKey });

  if (shared.length !== 32 || shared.equals(ZERO_SECRET)) {
    throw new CryptoValidationError(
      "Rahasia bersama X25519 tidak valid (titik berorde rendah ditolak).",
    );
  }
  return shared;
}

/**
 * Menurunkan kunci AES-256 (32 byte) via HKDF-SHA256 yang terikat pada epk dan kunci publik penerima.
 */
export function deriveHybridAesKey(
  sharedSecret: Buffer,
  epkRaw: Buffer,
  recipientPubRaw: Buffer,
): Buffer {
  if (sharedSecret.length !== 32 || sharedSecret.equals(ZERO_SECRET)) {
    throw new CryptoValidationError("Shared secret tidak valid untuk HKDF.");
  }
  const info = Buffer.concat([HYBRID_INFO_PREFIX, epkRaw, recipientPubRaw]);
  return Buffer.from(
    hkdfSync("sha256", sharedSecret, Buffer.alloc(0), info, AES_KEY_LENGTH_BYTES),
  );
}

/**
 * Membungkus data dengan enkripsi hibrida X25519 ephemeral + HKDF-SHA256 + AES-256-GCM.
 */
export function sealHybridPacket(
  recipientX25519PubHex: string,
  plaintext: Buffer,
  aad: Buffer,
): Buffer {
  if (!Buffer.isBuffer(plaintext) || plaintext.length === 0) {
    throw new CryptoValidationError("Plaintext untuk enkripsi hibrida tidak boleh kosong.");
  }
  if (!Buffer.isBuffer(aad)) {
    throw new CryptoValidationError("AAD harus berupa Buffer.");
  }

  const validRecipientPubHex = validateHex32Bytes(recipientX25519PubHex, "Kunci publik X25519 penerima");
  const recipientPubRaw = Buffer.from(validRecipientPubHex, "hex");

  // 1. Bangkitkan kunci X25519 sementara sekali pakai per paket (CSPRNG)
  const ephemeral = generateX25519KeyPair();
  const epkRaw = Buffer.from(ephemeral.publicKeyHex, "hex");

  // 2. Kesepakatan kunci X25519 & penurunan kunci AES-256 via HKDF-SHA256
  const shared = computeX25519SharedSecret(ephemeral.privateKeyHex, validRecipientPubHex);
  const aesKey = deriveHybridAesKey(shared, epkRaw, recipientPubRaw);

  // 3. Nonce 96-bit segar per paket (CSPRNG) + Enkripsi Terautentikasi AES-256-GCM
  const nonce = randomBytes(NONCE_LENGTH_BYTES);
  const cipher = createCipheriv("aes-256-gcm", aesKey, nonce, {
    authTagLength: TAG_LENGTH_BYTES,
  });
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // epk (32B) || nonce (12B) || ciphertext || tag (16B)
  return Buffer.concat([epkRaw, nonce, ciphertext, authTag]);
}

/**
 * Membuka paket enkripsi hibrida di sisi penerima (fail-closed bila dimodifikasi / kunci / AAD salah).
 */
export function openHybridPacket(
  recipientX25519PrivHex: string,
  recipientX25519PubHex: string,
  packet: Buffer,
  aad: Buffer,
): Buffer {
  const minSize = EPK_LENGTH_BYTES + NONCE_LENGTH_BYTES + TAG_LENGTH_BYTES + 1;
  if (!Buffer.isBuffer(packet) || packet.length < minSize) {
    throw new CryptoAuthenticationError("Paket hibrida terlalu pendek atau rusak.");
  }
  if (!Buffer.isBuffer(aad)) {
    throw new CryptoValidationError("AAD harus berupa Buffer.");
  }

  const validRecipientPrivHex = validateHex32Bytes(recipientX25519PrivHex, "Kunci privat X25519 penerima");
  const validRecipientPubHex = validateHex32Bytes(recipientX25519PubHex, "Kunci publik X25519 penerima");

  const epkRaw = packet.subarray(0, EPK_LENGTH_BYTES);
  const nonce = packet.subarray(EPK_LENGTH_BYTES, EPK_LENGTH_BYTES + NONCE_LENGTH_BYTES);
  const authTag = packet.subarray(packet.length - TAG_LENGTH_BYTES);
  const ciphertext = packet.subarray(
    EPK_LENGTH_BYTES + NONCE_LENGTH_BYTES,
    packet.length - TAG_LENGTH_BYTES,
  );

  // Tolak epk nol atau cacat (fail-closed)
  const epkHex = epkRaw.toString("hex");
  const shared = computeX25519SharedSecret(validRecipientPrivHex, epkHex);
  const aesKey = deriveHybridAesKey(shared, epkRaw, Buffer.from(validRecipientPubHex, "hex"));

  try {
    const decipher = createDecipheriv("aes-256-gcm", aesKey, nonce, {
      authTagLength: TAG_LENGTH_BYTES,
    });
    decipher.setAAD(aad);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new CryptoAuthenticationError(
      "Autentikasi paket hibrida gagal: data/tag dimodifikasi, AAD tidak cocok, atau bukan untuk penerima ini.",
    );
  }
}

// ============================================================================
// Sambungan Kompatibilitas T1 -> T2 (PBKDF2 210.000 + AES-256-GCM + AAD)
// Format identik dengan crypto/aead_crypto.py:
//   piloty_aead_v02$<salt_hex>$<nonce_hex>$<ciphertext_hex>$<tag_hex>
// ============================================================================

export function deriveKeyFromMasterPasswordT1(masterPassword: string, salt: Buffer): Buffer {
  if (!masterPassword || typeof masterPassword !== "string") {
    throw new CryptoValidationError("Master password wajib berupa string non-kosong.");
  }
  if (!Buffer.isBuffer(salt) || salt.length !== SALT_LENGTH_BYTES) {
    throw new CryptoValidationError(`Salt wajib berupa ${SALT_LENGTH_BYTES} byte.`);
  }
  return pbkdf2Sync(
    masterPassword,
    salt,
    PBKDF2_ITERATIONS_T1,
    AES_KEY_LENGTH_BYTES,
    "sha256",
  );
}

export function sealSecretT2Compatible(
  plaintext: string,
  masterPassword: string,
  aad: string,
): string {
  if (!plaintext || typeof plaintext !== "string") {
    throw new CryptoValidationError("Plaintext tidak boleh kosong.");
  }
  const salt = randomBytes(SALT_LENGTH_BYTES);
  const key = deriveKeyFromMasterPasswordT1(masterPassword, salt);
  const nonce = randomBytes(NONCE_LENGTH_BYTES);

  const cipher = createCipheriv("aes-256-gcm", key, nonce, {
    authTagLength: TAG_LENGTH_BYTES,
  });
  cipher.setAAD(Buffer.from(aad ?? "", "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    "piloty_aead_v02",
    salt.toString("hex"),
    nonce.toString("hex"),
    ciphertext.toString("hex"),
    tag.toString("hex"),
  ].join("$");
}

export function openSecretT2Compatible(
  payload: string,
  masterPassword: string,
  aad: string,
): string {
  if (!payload || typeof payload !== "string") {
    throw new CryptoValidationError("Payload AEAD tidak boleh kosong.");
  }
  const parts = payload.split("$");
  if (parts.length !== 5 || parts[0] !== "piloty_aead_v02") {
    throw new CryptoAuthenticationError("Format payload AEAD v0.2 tidak dikenal.");
  }

  const salt = Buffer.from(parts[1], "hex");
  const nonce = Buffer.from(parts[2], "hex");
  const ciphertext = Buffer.from(parts[3], "hex");
  const tag = Buffer.from(parts[4], "hex");

  if (
    salt.length !== SALT_LENGTH_BYTES ||
    nonce.length !== NONCE_LENGTH_BYTES ||
    tag.length !== TAG_LENGTH_BYTES
  ) {
    throw new CryptoAuthenticationError("Panjang elemen payload AEAD tidak valid.");
  }

  const key = deriveKeyFromMasterPasswordT1(masterPassword, salt);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, nonce, {
      authTagLength: TAG_LENGTH_BYTES,
    });
    decipher.setAAD(Buffer.from(aad ?? "", "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    throw new CryptoAuthenticationError(
      "Autentikasi AEAD gagal: ciphertext/tag rusak, AAD tidak cocok, atau kunci salah.",
    );
  }
}
