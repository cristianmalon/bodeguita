import { describe, expect, it } from "vitest";
import { hashContrasena, verificarContrasena } from "@/servidor/auth/contrasenas";
import { cerrarSesion, crearSesion, DURACION_SESION_MS, usuarioDeToken } from "@/servidor/auth/sesiones";
import { asegurarRol, autenticar } from "@/servidor/auth/usuarios";
import { crearDbPrueba, crearUsuariosPrueba } from "../soporte/db";

describe("contraseñas", () => {
  it("valida la correcta y rechaza la incorrecta", () => {
    const hash = hashContrasena("clave-inventada-123");
    expect(verificarContrasena("clave-inventada-123", hash)).toBe(true);
    expect(verificarContrasena("otra-clave", hash)).toBe(false);
  });

  it("el hash no contiene la contraseña y usa sal distinta", () => {
    const a = hashContrasena("clave-inventada-123");
    const b = hashContrasena("clave-inventada-123");
    expect(a).not.toContain("clave-inventada-123");
    expect(a).not.toBe(b);
  });

  it("formatos inválidos no validan", () => {
    expect(verificarContrasena("x", "texto-plano")).toBe(false);
    expect(verificarContrasena("x", "scrypt$1$1$1$$")).toBe(false);
  });
});

describe("autenticación", () => {
  it("devuelve el usuario solo con credenciales correctas", () => {
    const db = crearDbPrueba();
    crearUsuariosPrueba(db);
    expect(autenticar(db, "vendedor@prueba.test", "contrasena-prueba-2")?.rol).toBe("vendedor");
    expect(autenticar(db, "VENDEDOR@prueba.test", "contrasena-prueba-2")?.rol).toBe("vendedor");
    expect(autenticar(db, "vendedor@prueba.test", "incorrecta")).toBeNull();
    expect(autenticar(db, "nadie@prueba.test", "contrasena-prueba-2")).toBeNull();
  });
});

describe("sesiones", () => {
  it("una sesión vigente identifica al usuario y guarda solo el HMAC del token", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    const { token } = crearSesion(db, dueno.id);
    expect(usuarioDeToken(db, token)?.id).toBe(dueno.id);
    const fila = db.prepare("SELECT token_hash FROM sesiones").get() as { token_hash: string };
    expect(fila.token_hash).not.toBe(token);
    expect(fila.token_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("una sesión cerrada o expirada no se acepta", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    const ahora = new Date("2026-11-23T15:00:00.000Z");
    const { token } = crearSesion(db, dueno.id, ahora);
    expect(usuarioDeToken(db, token, new Date(ahora.getTime() + DURACION_SESION_MS + 1))).toBeNull();
    cerrarSesion(db, token);
    expect(usuarioDeToken(db, token, ahora)).toBeNull();
    expect(usuarioDeToken(db, "token-inventado", ahora)).toBeNull();
    expect(usuarioDeToken(db, undefined, ahora)).toBeNull();
  });
});

describe("roles", () => {
  it("asegurarRol rechaza otro rol o la falta de usuario", () => {
    const db = crearDbPrueba();
    const { dueno, vendedor } = crearUsuariosPrueba(db);
    expect(() => asegurarRol(dueno, "dueno")).not.toThrow();
    expect(() => asegurarRol(vendedor, "dueno")).toThrow("No tienes permiso para esta acción");
    expect(() => asegurarRol(null, "vendedor")).toThrow("No tienes permiso para esta acción");
  });
});
