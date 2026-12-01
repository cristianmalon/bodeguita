import { describe, expect, it } from "vitest";
import { credencialesDe, esHostLocal } from "../../scripts/soporte/host-local";

// Cadenas inventadas: ningún host, usuario ni contraseña es real.
describe("esHostLocal", () => {
  it.each([
    "postgresql://bodeguita_app:clave-inventada@localhost:54322/postgres",
    "postgres://bodeguita_app:clave-inventada@127.0.0.1:54329/postgres",
    "postgresql://bodeguita_app:clave-inventada@[::1]:54322/postgres",
    "postgresql://bodeguita_app:clave-inventada@LOCALHOST:54322/postgres",
  ])("acepta %s", (cadena) => {
    expect(esHostLocal(cadena)).toBe(true);
  });

  it.each([
    ["un host remoto", "postgresql://bodeguita_app:clave-inventada@db.ejemplo.test:6543/postgres"],
    ["un host que empieza con localhost", "postgresql://u:c@localhost.ejemplo.test:5432/postgres"],
    ["una cadena vacía", ""],
    ["undefined", undefined],
    ["una ruta de archivo SQLite", "data/bodeguita.db"],
    ["otro protocolo", "http://localhost:3000"],
  ])("rechaza %s", (_caso, cadena) => {
    expect(esHostLocal(cadena)).toBe(false);
  });
});

describe("credencialesDe", () => {
  it("toma el rol antes del punto del usuario del pooler", () => {
    expect(credencialesDe("postgresql://bodeguita_app.proyecto-inventado:clave%40inventada@localhost:54329/postgres")).toEqual({
      rol: "bodeguita_app",
      contrasena: "clave@inventada",
    });
  });
});
