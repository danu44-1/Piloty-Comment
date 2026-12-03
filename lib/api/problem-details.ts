import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import { skemaId } from "@/lib/scheme/api-user";

export const CONTENT_TYPE_PROBLEM_JSON = "application/problem+json";

export interface InvalidParam {
  name: string;
  reason: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  "invalid-params"?: InvalidParam[];
  [key: string]: unknown;
}

export interface BuatProblemDetailsOptions {
  type?: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  invalidParams?: InvalidParam[];
  extensions?: Record<string, unknown>;
}

/**
 * Pembangun utama respon standar RFC 9457 Problem Details
 * Header: Content-Type: application/problem+json
 */
export function responProblemDetails(opsi: BuatProblemDetailsOptions): NextResponse {
  const payload: ProblemDetails = {
    type: opsi.type ?? `https://api.piloty.test/errors/${opsi.status}`,
    title: opsi.title,
    status: opsi.status,
    detail: opsi.detail,
    ...(opsi.instance ? { instance: opsi.instance } : {}),
    ...(opsi.invalidParams && opsi.invalidParams.length > 0
      ? { "invalid-params": opsi.invalidParams }
      : {}),
    ...(opsi.extensions ?? {}),
  };

  return NextResponse.json(payload, {
    status: opsi.status,
    headers: {
      "Content-Type": CONTENT_TYPE_PROBLEM_JSON,
    },
  });
}

/**
 * Helper Galat 400: JSON rusak / sintaks malformed
 */
export function galatJsonRusak(instance?: string, detail?: string): NextResponse {
  return responProblemDetails({
    type: "https://api.piloty.test/errors/bad-request",
    title: "Bad Request",
    status: 400,
    detail: detail ?? "Sintaks payload JSON rusak atau tidak dapat diuraikan.",
    instance,
  });
}

/**
 * Helper Galat 400: Parameter kueri rusak / sintaks malformed
 */
export function galatQueryRusak(instance?: string, detail?: string): NextResponse {
  return responProblemDetails({
    type: "https://api.piloty.test/errors/bad-request",
    title: "Bad Request",
    status: 400,
    detail: detail ?? "Sintaks atau pengodean parameter kueri URL tidak valid.",
    instance,
  });
}

/**
 * Helper Galat 422: Validasi isi entitas gagal (Zod validation error)
 */
export function galatValidasiZod(error: ZodError, instance?: string): NextResponse {
  const invalidParams: InvalidParam[] = error.issues.map((issue) => ({
    name: issue.path.length > 0 ? issue.path.join(".") : "body",
    reason: issue.message,
  }));

  return responProblemDetails({
    type: "https://api.piloty.test/errors/validation-error",
    title: "Unprocessable Content",
    status: 422,
    detail: "Data masukan tidak memenuhi ketentuan validasi skema.",
    instance,
    invalidParams,
  });
}

/**
 * Helper Baca ID: Membaca dan memvalidasi ID dari path parameter
 * Mengembalikan { id: number } jika valid, atau { errorResponse: NextResponse } jika invalid (HTTP 400).
 */
export function bacaIdDariParam(
  param: unknown,
  instance?: string,
): { id: number; errorResponse?: never } | { id?: never; errorResponse: NextResponse } {
  const hasil = skemaId.safeParse(param);
  if (!hasil.success) {
    return {
      errorResponse: responProblemDetails({
        type: "https://api.piloty.test/errors/invalid-id",
        title: "Bad Request",
        status: 400,
        detail: "Parameter ID harus berupa bilangan bulat positif.",
        instance,
        invalidParams: [
          {
            name: "id",
            reason: hasil.error.issues[0]?.message ?? "ID harus berupa bilangan bulat positif.",
          },
        ],
      }),
    };
  }

  return { id: hasil.data };
}

/**
 * Helper Galat 404: Sumber daya tidak ditemukan
 */
export function galatTidakDitemukan(
  resource: string,
  id: number | string,
  instance?: string,
): NextResponse {
  return responProblemDetails({
    type: "https://api.piloty.test/errors/not-found",
    title: "Not Found",
    status: 404,
    detail: `${resource} dengan pengenal '${id}' tidak ditemukan.`,
    instance,
  });
}

/**
 * Helper Galat 409: Konflik integritas data (misal email duplikat Prisma P2002)
 */
export function galatKonflik(detail: string, instance?: string): NextResponse {
  return responProblemDetails({
    type: "https://api.piloty.test/errors/conflict",
    title: "Conflict",
    status: 409,
    detail,
    instance,
  });
}

/**
 * Helper Galat 500: Kesalahan tak terduga pada server
 */
export function galatServer(detail?: string, instance?: string): NextResponse {
  return responProblemDetails({
    type: "https://api.piloty.test/errors/internal-server-error",
    title: "Internal Server Error",
    status: 500,
    detail: detail ?? "Terjadi kesalahan internal pada pemrosesan server.",
    instance,
  });
}
