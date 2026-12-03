import { skemaId, skemaPostUser, skemaPatchUser, skemaUserQuery } from "../lib/scheme/api-user";
import { galatJsonRusak, galatValidasiZod, bacaIdDariParam } from "../lib/api/problem-details";

console.log("=== 1. Uji Skema ID ===");
console.log("ID '1' valid:", skemaId.safeParse("1").success);
console.log("ID '42' valid:", skemaId.safeParse("42").success);
console.log("ID 5 (number) valid:", skemaId.safeParse(5).success);
console.log("ID '0' ditolak:", !skemaId.safeParse("0").success);
console.log("ID '-5' ditolak:", !skemaId.safeParse("-5").success);
console.log("ID '1.5' desimal ditolak:", !skemaId.safeParse("1.5").success);
console.log("ID 'abc' ditolak:", !skemaId.safeParse("abc").success);
console.log("ID '' kosong ditolak:", !skemaId.safeParse("").success);

const hasilBacaId = bacaIdDariParam("42");
console.log("bacaIdDariParam('42') -> id:", hasilBacaId.id);
const hasilBacaIdGagal = bacaIdDariParam("abc", "/api/v1/users/abc");
console.log("bacaIdDariParam('abc') status:", hasilBacaIdGagal.errorResponse?.status);

console.log("\n=== 2. Uji Skema POST User ===");
console.log(
  "POST valid:",
  skemaPostUser.safeParse({ email: "test@piloty.test", kataSandi: "Password123!" }).success
);
console.log(
  "POST alias password:",
  skemaPostUser.safeParse({ email: "test@piloty.test", password: "Password123!" }).success
);
console.log(
  "POST email salah ditolak:",
  !skemaPostUser.safeParse({ email: "bukan-email", kataSandi: "Password123!" }).success
);
console.log(
  "POST kata sandi < 8 karakter ditolak:",
  !skemaPostUser.safeParse({ email: "test@piloty.test", kataSandi: "pendek" }).success
);

console.log("\n=== 3. Uji Skema PATCH User (Minimal 1 Field) ===");
console.log("PATCH empty {} ditolak:", !skemaPatchUser.safeParse({}).success);
console.log(
  "PATCH email saja valid:",
  skemaPatchUser.safeParse({ email: "baru@piloty.test" }).success
);
console.log(
  "PATCH kataSandi saja valid:",
  skemaPatchUser.safeParse({ kataSandi: "PasswordBaru123!" }).success
);
console.log(
  "PATCH keduanya valid:",
  skemaPatchUser.safeParse({ email: "baru@piloty.test", kataSandi: "PasswordBaru123!" }).success
);
console.log(
  "PATCH email salah ditolak:",
  !skemaPatchUser.safeParse({ email: "bukan-email" }).success
);

console.log("\n=== 4. Uji Skema Query (Halaman & Batas maks 50) ===");
const queryDefault = skemaUserQuery.safeParse({});
console.log("Query default:", queryDefault.data);
console.log(
  "Query page=2 limit=25:",
  skemaUserQuery.safeParse({ page: "2", limit: "25", search: "demo" }).data
);
console.log(
  "Query alias halaman=3 batas=20:",
  skemaUserQuery.safeParse({ halaman: "3", batas: "20" }).data
);
console.log(
  "Query limit 50 valid:",
  skemaUserQuery.safeParse({ limit: "50" }).success
);
console.log(
  "Query limit 51 (> 50) ditolak:",
  !skemaUserQuery.safeParse({ limit: "51" }).success
);
console.log(
  "Query limit 0 ditolak:",
  !skemaUserQuery.safeParse({ limit: "0" }).success
);
console.log(
  "Query page 0 ditolak:",
  !skemaUserQuery.safeParse({ page: "0" }).success
);

console.log("\n=== 5. Uji Helper RFC 9457 Problem Details ===");
const err400 = galatJsonRusak("/api/v1/users");
console.log("Galat 400 status:", err400.status);
console.log("Galat 400 Content-Type:", err400.headers.get("content-type"));

const zodTest = skemaPostUser.safeParse({ email: "bad", kataSandi: "123" });
if (!zodTest.success) {
  const err422 = galatValidasiZod(zodTest.error, "/api/v1/users");
  console.log("Galat 422 status:", err422.status);
  console.log("Galat 422 Content-Type:", err422.headers.get("content-type"));
}
