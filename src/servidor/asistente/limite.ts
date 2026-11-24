import "server-only";
import type { Db } from "../db/tipos";

/**
 * Límite diario de preguntas por dueño y día de Lima (design D7). La reserva es una sola sentencia
 * dentro de una transacción IMMEDIATE: dos pestañas a la vez no pueden pasar el límite.
 * Solo se guarda el conteo, nunca el texto ni el tipo de pregunta.
 */
export function reservarCupo(db: Db, usuarioId: number, fechaLima: string, limite: number): number | null {
  return db
    .transaction((): number | null => {
      const cambio = db
        .prepare(
          `INSERT INTO asistente_uso (usuario_id, fecha_lima, preguntas) VALUES (?, ?, 1)
           ON CONFLICT (usuario_id, fecha_lima) DO UPDATE SET preguntas = preguntas + 1 WHERE preguntas < ?`,
        )
        .run(usuarioId, fechaLima, limite);
      if (cambio.changes === 0) return null;
      return limite - usadas(db, usuarioId, fechaLima);
    })
    .immediate();
}

export function preguntasRestantes(db: Db, usuarioId: number, fechaLima: string, limite: number): number {
  return Math.max(0, limite - usadas(db, usuarioId, fechaLima));
}

function usadas(db: Db, usuarioId: number, fechaLima: string): number {
  const fila = db.prepare("SELECT preguntas FROM asistente_uso WHERE usuario_id = ? AND fecha_lima = ?").get(usuarioId, fechaLima) as
    | { preguntas: number }
    | undefined;
  return fila?.preguntas ?? 0;
}
