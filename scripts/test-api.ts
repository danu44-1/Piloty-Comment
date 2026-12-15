import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

// Mock server-only agar script pengujian mandiri dapat mengimpor Route Handlers tanpa error Next.js
const req = createRequire(import.meta.url);
try {
  const serverOnlyPath = req.resolve("server-only");
  req.cache[serverOnlyPath] = {
    id: serverOnlyPath,
    filename: serverOnlyPath,
    loaded: true,
    exports: {},
  } as unknown as NodeModule;
} catch {
  // Abaikan jika tidak ditemukan
}

import { NextRequest } from "next/server";

function buatRequest(
  url: string,
  method = "GET",
  body?: unknown,
  isMalformedJson = false
): NextRequest {
  const headers = new Headers();
  headers.set("Content-Type", "application/json");

  let reqBody: string | undefined = undefined;
  if (isMalformedJson) {
    reqBody = "INVALID_JSON_{xyz";
  } else if (body !== undefined) {
    reqBody = JSON.stringify(body);
  }

  return new NextRequest(new URL(url, "http://localhost:3000"), {
    method,
    headers,
    body: reqBody,
  });
}

async function jalankanPengujian() {
  console.log("=================================================");
  console.log("   UJI VERIFIKASI LENGKAP API PILOTY COMMENT     ");
  console.log("=================================================\n");

  const { GET: getUsers, POST: postUser } = await import("../app/api/v1/users/route");
  const {
    GET: getUserDetail,
    PATCH: patchUser,
    DELETE: deleteUser,
  } = await import("../app/api/v1/users/[id]/route");
  const { GET: getUserSessions } = await import("../app/api/v1/users/[id]/sessions/route");
  const { prisma } = await import("../lib/db/prisma");

  let totalUji = 0;
  let lulus = 0;

  function catatHasil(nama: string, kondisi: boolean | undefined, detail = "") {
    totalUji++;
    if (Boolean(kondisi)) {
      lulus++;
      console.log(`[PASS] Uji ${totalUji}: ${nama}`);
    } else {
      console.error(`[FAIL] Uji ${totalUji}: ${nama} -> ${detail}`);
    }
  }

  try {
    // 1. GET Koleksi Default (200 OK)
    const req1 = buatRequest("/api/v1/users");
    const res1 = await getUsers(req1);
    const body1 = await res1.json();
    catatHasil("GET /api/v1/users default (200 OK)", res1.status === 200 && Array.isArray(body1.data));

    // 2. GET Koleksi Paginasi & Filter (200 OK)
    const req2 = buatRequest("/api/v1/users?page=1&limit=5");
    const res2 = await getUsers(req2);
    const body2 = await res2.json();
    catatHasil("GET /api/v1/users?page=1&limit=5 paginasi (200 OK)", res2.status === 200 && body2.pagination.limit === 5);

    // 3. GET Koleksi Galat 422: Limit > 50
    const req3 = buatRequest("/api/v1/users?limit=100");
    const res3 = await getUsers(req3);
    const body3 = await res3.json();
    catatHasil(
      "GET /api/v1/users?limit=100 (422 Unprocessable Content RFC 9457)",
      res3.status === 422 &&
        res3.headers.get("content-type")?.includes("problem+json") &&
        body3["invalid-params"]?.length > 0
    );

    // 4. GET Koleksi Galat 400: Query rusak / malformed encoding
    const req4 = buatRequest("/api/v1/users?search=%E0%A4%A");
    const res4 = await getUsers(req4);
    const body4 = await res4.json();
    catatHasil(
      "GET /api/v1/users?search=%E0%A4%A query rusak (400 Bad Request RFC 9457)",
      res4.status === 400 &&
        res4.headers.get("content-type")?.includes("problem+json") &&
        body4.title === "Bad Request"
    );

    // 5. POST Galat 400: JSON rusak / malformed syntax
    const req5 = buatRequest("/api/v1/users", "POST", undefined, true);
    const res5 = await postUser(req5);
    const body5 = await res5.json();
    catatHasil(
      "POST /api/v1/users JSON rusak (400 Bad Request RFC 9457)",
      res5.status === 400 &&
        res5.headers.get("content-type")?.includes("problem+json") &&
        body5.title === "Bad Request"
    );

    // 6. POST Galat 422: Format email salah
    const req6 = buatRequest("/api/v1/users", "POST", {
      email: "bukan-email",
      kataSandi: "PasswordValid123!",
    });
    const res6 = await postUser(req6);
    const body6 = await res6.json();
    catatHasil(
      "POST /api/v1/users email salah (422 Unprocessable Content)",
      res6.status === 422 &&
        body6["invalid-params"]?.some((p: { name: string }) => p.name === "email")
    );

    // 7. POST Galat 422: Kata sandi < 8 karakter
    const req7 = buatRequest("/api/v1/users", "POST", {
      email: "kreator@piloty.test",
      kataSandi: "pendek",
    });
    const res7 = await postUser(req7);
    const body7 = await res7.json();
    catatHasil(
      "POST /api/v1/users kata sandi pendek (422 Unprocessable Content)",
      res7.status === 422 &&
        body7["invalid-params"]?.some((p: { name: string }) => p.name === "kataSandi")
    );

    // 8. POST Berhasil: Buat User Baru (201 Created + Location header + tanpa rahasia)
    const emailUnik = `kreator.${Date.now()}@piloty.test`;
    const req8 = buatRequest("/api/v1/users", "POST", {
      email: emailUnik,
      kataSandi: "PasswordKuat123!",
    });
    const res8 = await postUser(req8);
    const body8 = await res8.json();
    const idBaru = body8.id;
    catatHasil(
      "POST /api/v1/users sukses (201 Created + Location header)",
      res8.status === 201 &&
        res8.headers.get("location") === `/api/v1/users/${idBaru}` &&
        body8.email === emailUnik &&
        body8.salt === undefined &&
        body8.passwordHash === undefined
    );

    // 9. POST Galat 409: Duplikasi email (P2002)
    const req9 = buatRequest("/api/v1/users", "POST", {
      email: emailUnik,
      kataSandi: "PasswordKuat123!",
    });
    const res9 = await postUser(req9);
    const body9 = await res9.json();
    catatHasil(
      "POST /api/v1/users email duplikat (409 Conflict via P2002)",
      res9.status === 409 &&
        res9.headers.get("content-type")?.includes("problem+json") &&
        body9.title === "Conflict"
    );

    // 10. GET Detail Pengguna Valid (200 OK)
    const req10 = buatRequest(`/api/v1/users/${idBaru}`);
    const res10 = await getUserDetail(req10, {
      params: Promise.resolve({ id: String(idBaru) }),
    });
    const body10 = await res10.json();
    catatHasil(
      "GET /api/v1/users/{id} akun valid (200 OK)",
      res10.status === 200 && body10.id === idBaru && body10.salt === undefined
    );

    // 11. GET Detail ID Bukan Integer Positif (400 Bad Request)
    const req11 = buatRequest("/api/v1/users/abc");
    const res11 = await getUserDetail(req11, {
      params: Promise.resolve({ id: "abc" }),
    });
    catatHasil(
      "GET /api/v1/users/abc ID tidak valid (400 Bad Request RFC 9457)",
      res11.status === 400 && res11.headers.get("content-type")?.includes("problem+json")
    );

    // 12. GET Detail ID Tidak Ada (404 Not Found)
    const req12 = buatRequest("/api/v1/users/99999999");
    const res12 = await getUserDetail(req12, {
      params: Promise.resolve({ id: "99999999" }),
    });
    catatHasil(
      "GET /api/v1/users/99999999 tidak ada (404 Not Found RFC 9457)",
      res12.status === 404 && res12.headers.get("content-type")?.includes("problem+json")
    );

    // 13. PATCH Pembaruan Parsial Sukses (200 OK)
    const emailTerbaru = `diperbarui.${Date.now()}@piloty.test`;
    const req13 = buatRequest(`/api/v1/users/${idBaru}`, "PATCH", {
      email: emailTerbaru,
    });
    const res13 = await patchUser(req13, {
      params: Promise.resolve({ id: String(idBaru) }),
    });
    const body13 = await res13.json();
    catatHasil(
      "PATCH /api/v1/users/{id} pembaruan email (200 OK)",
      res13.status === 200 && body13.email === emailTerbaru
    );

    // 14. PATCH Galat 422: Body kosong {} (Tolak bodi kosong)
    const req14 = buatRequest(`/api/v1/users/${idBaru}`, "PATCH", {});
    const res14 = await patchUser(req14, {
      params: Promise.resolve({ id: String(idBaru) }),
    });
    catatHasil(
      "PATCH /api/v1/users/{id} tolak bodi kosong {} (422 Unprocessable Content)",
      res14.status === 422 && res14.headers.get("content-type")?.includes("problem+json")
    );

    // 15. PATCH Galat 404: Pengguna tidak ada (via P2025)
    const req15 = buatRequest("/api/v1/users/99999999", "PATCH", {
      email: "nyasar@piloty.test",
    });
    const res15 = await patchUser(req15, {
      params: Promise.resolve({ id: "99999999" }),
    });
    const body15 = await res15.json();
    catatHasil(
      "PATCH /api/v1/users/99999999 pengguna tidak ada (404 Not Found via P2025)",
      res15.status === 404 &&
        res15.headers.get("content-type")?.includes("problem+json") &&
        body15.title === "Not Found"
    );

    // 16. GET Relasi Sesi Pengguna Sukses (200 OK)
    // Buat sesi sintetis yang berelasi dengan user ini
    const sesiBaru = await prisma.session.create({
      data: {
        id: randomUUID(),
        token: randomUUID(),
        userId: String(idBaru),
        expiresAt: new Date(Date.now() + 8 * 3600 * 1000),
      },
    });
    const req16 = buatRequest(`/api/v1/users/${idBaru}/sessions`);
    const res16 = await getUserSessions(req16, {
      params: Promise.resolve({ id: String(idBaru) }),
    });
    const body16 = await res16.json();
    catatHasil(
      "GET /api/v1/users/{id}/sessions (200 OK dengan daftar sesi)",
      res16.status === 200 && Array.isArray(body16.data) && body16.data.length >= 1
    );

    // 17. GET Relasi Sesi Pengguna Tidak Ada (404 Not Found)
    const req17 = buatRequest("/api/v1/users/99999999/sessions");
    const res17 = await getUserSessions(req17, {
      params: Promise.resolve({ id: "99999999" }),
    });
    catatHasil(
      "GET /api/v1/users/99999999/sessions (404 Not Found)",
      res17.status === 404 && res17.headers.get("content-type")?.includes("problem+json")
    );

    // 18. DELETE Galat 409: Konflik relasi FK (onDelete: Restrict via P2003)
    // Pengguna masih memiliki sesi aktif dari uji 16
    const req18 = buatRequest(`/api/v1/users/${idBaru}`, "DELETE");
    const res18 = await deleteUser(req18, {
      params: Promise.resolve({ id: String(idBaru) }),
    });
    const body18 = await res18.json();
    catatHasil(
      "DELETE /api/v1/users/{id} saat ada sesi (409 Conflict via P2003 onDelete: Restrict)",
      res18.status === 409 &&
        res18.headers.get("content-type")?.includes("problem+json") &&
        body18.title === "Conflict"
    );

    // 19. Bersihkan sesi anak secara eksplisit agar dapat menguji penghapusan akun mandiri
    await prisma.session.delete({ where: { id: sesiBaru.id } });

    // 20. DELETE Sukses: Menghapus pengguna tanpa sesi anak (204 No Content tanpa bodi)
    const req20 = buatRequest(`/api/v1/users/${idBaru}`, "DELETE");
    const res20 = await deleteUser(req20, {
      params: Promise.resolve({ id: String(idBaru) }),
    });
    const body20Text = await res20.text();
    catatHasil(
      "DELETE /api/v1/users/{id} sukses tanpa relasi (204 No Content & bodi kosong)",
      res20.status === 204 && body20Text === ""
    );

    // 21. DELETE Galat 404: Menghapus pengguna yang sudah tidak ada (via P2025)
    const req21 = buatRequest(`/api/v1/users/${idBaru}`, "DELETE");
    const res21 = await deleteUser(req21, {
      params: Promise.resolve({ id: String(idBaru) }),
    });
    const body21 = await res21.json();
    catatHasil(
      "DELETE /api/v1/users/{id} record tidak ada (404 Not Found via P2025)",
      res21.status === 404 &&
        res21.headers.get("content-type")?.includes("problem+json") &&
        body21.title === "Not Found"
    );

    // 22. GET Detail sesudah dihapus (404 Not Found)
    const req22 = buatRequest(`/api/v1/users/${idBaru}`);
    const res22 = await getUserDetail(req22, {
      params: Promise.resolve({ id: String(idBaru) }),
    });
    catatHasil("GET /api/v1/users/{id} verifikasi pasca-DELETE (404 Not Found)", res22.status === 404);

    console.log("\n=================================================");
    console.log(`TOTAL UJI: ${totalUji} | LULUS: ${lulus} | GAGAL: ${totalUji - lulus}`);
    const persen = Math.round((lulus / totalUji) * 100);
    console.log(`PERSENTASE KELULUSAN: ${persen}%`);
    console.log("=================================================");
  } catch (error) {
    console.error("Kesalahan eksekusi pengujian:", error);
  } finally {
    const { prisma } = await import("../lib/db/prisma");
    await prisma.$disconnect();
  }
}

jalankanPengujian();
