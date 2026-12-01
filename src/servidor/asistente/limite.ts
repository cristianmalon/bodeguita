import "server-only";
import type { Db } from "../db/tipos";

/**
 * Límite diario de preguntas por dueño y día de Lima (design D7 del asistente; D4 de migrar-a-supabase).
 * La reserva es UNA sentencia: Postgres bloquea la fila del conflicto, así que dos pestañas a la vez
 * no pueden pasar el límite. Solo se guarda el conteo, nunca el texto ni el tipo de pregunta.
 * Devuelve las preguntas que quedan después de reservar, o null si ya no hay cupo.
 */
export async function reservarCupo(db: Db, usuarioId: number, fechaLima: string, limite: number): Promise<number | null> {
  const fila = await db.una<{ preguntas: number }>(
    `INSERT INTO asistente_uso (usuario_id, fecha_lima, preguntas) VALUES ($1, $2, 1)
     ON CONFLICT (usuario_id, fecha_lima) DO UPDATE SET preguntas = asistente_uso.preguntas + 1
      WHERE asistente_uso.preguntas < $3
     RETURNING preguntas`,
    [usuarioId, fechaLima, limite],
  );
  if (!fila || fila.preguntas > limite) return null;
  return limite - fila.preguntas;
}

export async function preguntasRestantes(db: Db, usuarioId: number, fechaLima: string, limite: number): Promise<number> {
  const fila = await db.una<{ preguntas: number }>(
    "SELECT preguntas FROM asistente_uso WHERE usuario_id = $1 AND fecha_lima = $2",
    [usuarioId, fechaLima],
  );
  return Math.max(0, limite - (fila?.preguntas ?? 0));
}
