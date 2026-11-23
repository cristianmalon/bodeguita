import "server-only";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const N = 16384;
const R = 8;
const P = 1;
const LONGITUD = 64;

/** Hash con scrypt y sal aleatoria. Formato: scrypt$N$r$p$sal$hash (base64). */
export function hashContrasena(contrasena: string): string {
  const sal = randomBytes(16);
  const hash = scryptSync(contrasena, sal, LONGITUD, { N, r: R, p: P });
  return ["scrypt", N, R, P, sal.toString("base64"), hash.toString("base64")].join("$");
}

/** Compara en tiempo constante. Devuelve false ante cualquier formato inválido. */
export function verificarContrasena(contrasena: string, almacenado: string): boolean {
  const partes = almacenado.split("$");
  if (partes.length !== 6 || partes[0] !== "scrypt") return false;
  const [, n, r, p, salTexto, hashTexto] = partes;
  const esperado = Buffer.from(hashTexto, "base64");
  if (esperado.length === 0) return false;
  try {
    const calculado = scryptSync(contrasena, Buffer.from(salTexto, "base64"), esperado.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    });
    return timingSafeEqual(calculado, esperado);
  } catch {
    return false;
  }
}

/** Hash de relleno para igualar el tiempo de respuesta cuando el correo no existe. */
let hashDeRelleno: string | undefined;
export function hashFicticio(): string {
  hashDeRelleno ??= hashContrasena(randomBytes(16).toString("hex"));
  return hashDeRelleno;
}
