import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import type { Db } from "../db/tipos";
import type { Usuario } from "./usuarios";

export const DURACION_SESION_MS = 12 * 60 * 60 * 1000;

function secreto(): string {
  const valor = process.env.AUTH_SECRET ?? "";
  if (valor.length < 32) {
    throw new Error("AUTH_SECRET no está configurado o tiene menos de 32 caracteres");
  }
  return valor;
}

/** En la base de datos solo se guarda el HMAC del token, nunca el token. */
export function hashToken(token: string): string {
  return createHmac("sha256", secreto()).update(token).digest("hex");
}

export async function crearSesion(
  db: Db,
  usuarioId: number,
  ahora: Date = new Date(),
): Promise<{ token: string; expiraEn: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiraEn = new Date(ahora.getTime() + DURACION_SESION_MS);
  await db.ejecutar("DELETE FROM sesiones WHERE expira_en <= $1", [ahora.toISOString()]);
  await db.ejecutar("INSERT INTO sesiones (usuario_id, token_hash, expira_en, creado_en) VALUES ($1, $2, $3, $4)", [
    usuarioId,
    hashToken(token),
    expiraEn.toISOString(),
    ahora.toISOString(),
  ]);
  return { token, expiraEn };
}

/** Usuario dueño de una sesión vigente, o null si el token no existe, expiró o fue cerrado. */
export async function usuarioDeToken(
  db: Db,
  token: string | undefined | null,
  ahora: Date = new Date(),
): Promise<Usuario | null> {
  if (!token || token.length > 200) return null;
  const fila = await db.una<Usuario>(
    `SELECT u.id, u.nombre, u.correo, u.rol
       FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
      WHERE s.token_hash = $1 AND s.expira_en > $2`,
    [hashToken(token), ahora.toISOString()],
  );
  return fila ?? null;
}

export async function cerrarSesion(db: Db, token: string | undefined | null): Promise<void> {
  if (!token) return;
  await db.ejecutar("DELETE FROM sesiones WHERE token_hash = $1", [hashToken(token)]);
}
