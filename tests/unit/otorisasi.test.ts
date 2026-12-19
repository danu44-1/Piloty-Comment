import { describe, expect, it } from "vitest";
import {
  boleh,
  cakupanRule,
  type Izin,
  type Peran,
} from "@/lib/otorisasi";

describe("Matriks Otorisasi RBAC (lib/otorisasi.ts)", () => {
  it.each<[Peran, Izin, boolean]>([
    ["MODERATOR", "rule:lihat", true],
    ["MODERATOR", "rule:buat", true],
    ["MODERATOR", "rule:ubah", true],
    ["MODERATOR", "rule:hapus", true],
    ["MODERATOR", "rule:kelola-semua", false],
    ["MODERATOR", "pengguna:lihat", false],
    ["MODERATOR", "pengguna:ubah-peran", false],
    ["MODERATOR", "pengguna:kelola", false],
    ["ADMIN", "rule:lihat", true],
    ["ADMIN", "rule:buat", true],
    ["ADMIN", "rule:ubah", true],
    ["ADMIN", "rule:hapus", true],
    ["ADMIN", "rule:kelola-semua", true],
    ["ADMIN", "pengguna:lihat", true],
    ["ADMIN", "pengguna:ubah-peran", true],
    ["ADMIN", "pengguna:kelola", true],
  ])("peran %s untuk izin %s -> %s", (peran, izin, hasil) => {
    expect(boleh({ peran }, izin)).toBe(hasil);
  });

  it("cakupanRule membatasi MODERATOR hanya pada pemilikId miliknya sendiri", () => {
    expect(cakupanRule({ id: "mod-1", peran: "MODERATOR" })).toEqual({
      pemilikId: "mod-1",
    });
  });

  it("cakupanRule membuka cakupan penuh ({}) untuk ADMIN", () => {
    expect(cakupanRule({ id: "adm-1", peran: "ADMIN" })).toEqual({});
  });
});
