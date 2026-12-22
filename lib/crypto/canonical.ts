/**
 * Validasi masukan (allowlist), normalisasi, dan kanonisasi JSON deterministik
 * untuk modul kriptografi Piloty Comment (v0.3-Crypto).
 *
 * Prinsip:
 * - Gagal tertutup (fail-closed): masukan tidak valid ditolak sebelum menyentuh primitif kripto.
 * - Kanonis deterministik: kunci objek diurutkan secara leksikografis agar tanda tangan Ed25519
 *   dan verifikasi selalu beroperasi di atas representasi byte UTF-8 yang identik.
 */

export const GENESIS_HASH = "0".repeat(64);
export const CRYPTO_PROTOCOL_VERSION = "piloty-v0.3";

const CHANNEL_ID_REGEX = /^[A-Za-z0-9_-]{3,48}$/;
const ACTOR_ID_REGEX = /^[A-Za-z0-9_@.-]{2,64}$/;
const PREV_SIG_REGEX = /^[0-9a-f]{64}(?:[0-9a-f]{64})?$/;
const SIGNATURE_HEX_REGEX = /^[0-9a-f]{128}$/;
const KEY_HEX_32B_REGEX = /^[0-9a-f]{64}$/;

export class CryptoValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CryptoValidationError";
  }
}

export class CryptoAuthenticationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CryptoAuthenticationError";
  }
}

export class BundleRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BundleRejectedError";
  }
}

export class KeyRegistryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KeyRegistryError";
  }
}

export type BundleMutationAction = "CREATE" | "UPDATE" | "DELETE" | "EXPORT";

const VALID_MUTATION_ACTIONS = new Set<string>([
  "CREATE",
  "UPDATE",
  "DELETE",
  "EXPORT",
]);

export interface RuleSnapshot {
  code: string;
  title: string;
  description: string;
  category: string;
  enabled: boolean;
}

export interface CanonicalBundlePayload {
  version: typeof CRYPTO_PROTOCOL_VERSION;
  channelId: string;
  actorId: string;
  kid: number;
  prevSig: string;
  exportedAt: string;
  mutationAction?: BundleMutationAction;
  rules: RuleSnapshot[];
}

export function validateMutationAction(
  action: unknown,
): BundleMutationAction | undefined {
  if (action === undefined) return undefined;
  if (typeof action !== "string" || !VALID_MUTATION_ACTIONS.has(action)) {
    throw new CryptoValidationError(
      "mutationAction tidak valid: harus salah satu dari CREATE, UPDATE, DELETE, atau EXPORT.",
    );
  }
  return action as BundleMutationAction;
}

export function validateChannelId(channelId: unknown): string {
  if (typeof channelId !== "string" || !CHANNEL_ID_REGEX.test(channelId.trim())) {
    throw new CryptoValidationError(
      "channelId tidak valid: wajib 3-48 karakter alfanumerik, '-', atau '_'.",
    );
  }
  return channelId.trim();
}

export function validateActorId(actorId: unknown): string {
  if (typeof actorId !== "string" || !ACTOR_ID_REGEX.test(actorId.trim())) {
    throw new CryptoValidationError(
      "actorId tidak valid: wajib 2-64 karakter (alfanumerik, _, @, ., -).",
    );
  }
  return actorId.trim();
}

export function validateKid(kid: unknown): number {
  if (typeof kid !== "number" || !Number.isInteger(kid) || kid < 1) {
    throw new CryptoValidationError("kid wajib berupa bilangan bulat positif (>= 1).");
  }
  return kid;
}

export function validateHex32Bytes(hex: unknown, label: string): string {
  if (typeof hex !== "string") {
    throw new CryptoValidationError(`${label} harus berupa string hex 64 karakter (32 byte).`);
  }
  const normalized = hex.trim().toLowerCase();
  if (!KEY_HEX_32B_REGEX.test(normalized)) {
    throw new CryptoValidationError(`${label} harus berupa string hex 64 karakter (32 byte).`);
  }
  return normalized;
}

export function validatePrevSig(prevSig: unknown): string {
  if (typeof prevSig !== "string") {
    throw new CryptoValidationError("prevSig harus berupa GENESIS (64 hex) atau tanda tangan Ed25519 (128 hex).");
  }
  const normalized = prevSig.trim().toLowerCase();
  if (!PREV_SIG_REGEX.test(normalized)) {
    throw new CryptoValidationError("Format prevSig tidak valid.");
  }
  return normalized;
}

export function validateSignatureHex(signatureHex: unknown): string {
  if (typeof signatureHex !== "string") {
    throw new CryptoValidationError("Tanda tangan Ed25519 harus berupa 128 karakter hex (64 byte).");
  }
  const normalized = signatureHex.trim().toLowerCase();
  if (!SIGNATURE_HEX_REGEX.test(normalized)) {
    throw new CryptoValidationError("Format tanda tangan Ed25519 tidak valid (wajib 128 hex).");
  }
  return normalized;
}

export function validateIsoTimestamp(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new CryptoValidationError(`${label} harus berupa timestamp ISO-8601 yang valid.`);
  }
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    throw new CryptoValidationError(`${label} bukan timestamp ISO-8601 yang valid.`);
  }
  return new Date(parsed).toISOString();
}

export function normalizeRuleSnapshot(raw: unknown): RuleSnapshot {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new CryptoValidationError("Setiap entri aturan moderasi harus berupa objek.");
  }
  const r = raw as Record<string, unknown>;
  if (
    typeof r.code !== "string" ||
    r.code.trim().length === 0 ||
    typeof r.title !== "string" ||
    r.title.trim().length === 0 ||
    typeof r.description !== "string" ||
    r.description.trim().length === 0 ||
    typeof r.category !== "string" ||
    r.category.trim().length === 0 ||
    typeof r.enabled !== "boolean"
  ) {
    throw new CryptoValidationError(
      "Aturan moderasi tidak valid: wajib memuat code, title, description, category (string non-kosong) dan enabled (boolean).",
    );
  }

  return {
    code: r.code.trim(),
    title: r.title.trim(),
    description: r.description.trim(),
    category: r.category.trim(),
    enabled: r.enabled,
  };
}

export function normalizeRuleList(
  rules: unknown,
  options?: { allowEmpty?: boolean },
): RuleSnapshot[] {
  if (!Array.isArray(rules)) {
    throw new CryptoValidationError("Daftar aturan moderasi harus berupa array.");
  }
  if (rules.length === 0 && !options?.allowEmpty) {
    throw new CryptoValidationError("Daftar aturan moderasi tidak boleh kosong.");
  }
  const normalized = rules.map(normalizeRuleSnapshot);
  // Urutkan berdasarkan code agar snapshot selalu deterministik
  return normalized.sort((a, b) => a.code.localeCompare(b.code));
}

function sortJsonKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJsonKeys);
  }
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = sortJsonKeys((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

/**
 * Menghasilkan serialisasi JSON kanonis deterministik (UTF-8 Buffer).
 */
export function canonicalizeJson(value: unknown): Buffer {
  return Buffer.from(JSON.stringify(sortJsonKeys(value)), "utf8");
}

/**
 * Membangun Associated Additional Data (AAD) untuk Context Binding AES-256-GCM.
 * Mengikat ciphertext pada versi protokol, channelId, tujuan, dan kid.
 */
export function buildBundleAad(channelId: string, kid: number): Buffer {
  const validChannel = validateChannelId(channelId);
  const validKid = validateKid(kid);
  return Buffer.from(
    `${CRYPTO_PROTOCOL_VERSION}|${validChannel}|rule-bundle|kid:${validKid}`,
    "utf8",
  );
}
