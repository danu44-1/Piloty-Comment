/**
 * Tanda Tangan Digital Ed25519 Berantai (RFC 8032 / NIST FIPS 186-5).
 *
 * Keunggulan:
 * - Deterministik (tanpa nonce acak yang rentan kebocoran kunci privat ala ECDSA PS3).
 * - Nirsangkal (non-repudiation): hanya pemegang kunci privat Ed25519 yang dapat menandatangani;
 *   pihak penerima/auditor cukup memegang kunci publik di registri.
 * - Berantai lintas kiriman: setiap tanda tangan mengikat `prevSig` sebelumnya sehingga
 *   penghapusan atau penukaran urutan arsip langsung terdeteksi.
 */

import { sign as cryptoSign, verify as cryptoVerify } from "node:crypto";
import {
  GENESIS_HASH,
  validatePrevSig,
  validateSignatureHex,
} from "./canonical";
import { ed25519PrivateKeyFromHex, ed25519PublicKeyFromHex } from "./keys";

/**
 * Menandatangani pesan mentah (bytes) menggunakan Ed25519 (RFC 8032 murni).
 * Dipakai untuk pengujian vektor uji standar RFC 8032 maupun lapisan bawah penandatanganan.
 */
export function signEd25519Raw(privateKeyHex: string, message: Buffer): string {
  const privKey = ed25519PrivateKeyFromHex(privateKeyHex);
  return cryptoSign(null, message, privKey).toString("hex");
}

/**
 * Memverifikasi tanda tangan Ed25519 atas pesan mentah (fail-closed: galat -> false).
 */
export function verifyEd25519Raw(
  publicKeyHex: string,
  message: Buffer,
  signatureHex: string,
): boolean {
  try {
    const validSigHex = validateSignatureHex(signatureHex);
    const pubKey = ed25519PublicKeyFromHex(publicKeyHex);
    return cryptoVerify(null, message, pubKey, Buffer.from(validSigHex, "hex"));
  } catch {
    return false;
  }
}

/**
 * Menyusun pesan berantai yang ditandatangani: prevSigBytes || canonicalPayloadBytes.
 */
export function buildChainedSigningMessage(
  prevSigHex: string,
  canonicalPayloadBytes: Buffer,
): Buffer {
  const validPrev = validatePrevSig(prevSigHex);
  return Buffer.concat([Buffer.from(validPrev, "hex"), canonicalPayloadBytes]);
}

/**
 * Menandatangani payload kanonis paket aturan moderasi secara berantai dengan Ed25519.
 */
export function signChainedPayload(
  privateKeyHex: string,
  canonicalPayloadBytes: Buffer,
  prevSigHex: string = GENESIS_HASH,
): string {
  const message = buildChainedSigningMessage(prevSigHex, canonicalPayloadBytes);
  return signEd25519Raw(privateKeyHex, message);
}

/**
 * Memverifikasi tanda tangan Ed25519 berantai atas payload kanonis (fail-closed).
 */
export function verifyChainedPayload(
  publicKeyHex: string,
  canonicalPayloadBytes: Buffer,
  signatureHex: string,
  prevSigHex: string = GENESIS_HASH,
): boolean {
  try {
    const message = buildChainedSigningMessage(prevSigHex, canonicalPayloadBytes);
    return verifyEd25519Raw(publicKeyHex, message, signatureHex);
  } catch {
    return false;
  }
}
