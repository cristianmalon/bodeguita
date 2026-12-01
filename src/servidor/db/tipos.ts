/**
 * Interfaz propia y delgada sobre Postgres (design D1). La implementan el adaptador `pg` (producción)
 * y el de pglite (pruebas unitarias), así los servicios no dependen de ningún driver.
 *
 * - Parámetros con `$1`, `$2`… (nunca texto concatenado).
 * - Los `int8` (COUNT, SUM) llegan como `number`, los `timestamptz` como texto ISO UTC
 *   y los `date` como "AAAA-MM-DD", para que `dominio/` no cambie.
 * - Dentro de `transaccion(fn)` se usa SOLO el `tx` recibido: `db` correría en otra conexión,
 *   fuera de la transacción.
 */
export type Fila = Record<string, unknown>;

export type ResultadoEjecucion = { filas: Fila[]; cantidad: number };

export interface Db {
  /** Todas las filas de una consulta. */
  consultar<T = Fila>(sql: string, parametros?: readonly unknown[]): Promise<T[]>;
  /** La primera fila, o undefined. */
  una<T = Fila>(sql: string, parametros?: readonly unknown[]): Promise<T | undefined>;
  /** Para INSERT, UPDATE y DELETE: filas de RETURNING y cantidad de filas afectadas. */
  ejecutar(sql: string, parametros?: readonly unknown[]): Promise<ResultadoEjecucion>;
  /** BEGIN … COMMIT en una sola conexión; ROLLBACK si `fn` lanza. Anidada, reutiliza la transacción en curso. */
  transaccion<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

/** Lo mínimo que se necesita de un driver para armar una `Db`. */
export type Ejecutor = {
  query(sql: string, parametros?: readonly unknown[]): Promise<{ rows: Fila[]; cantidad: number }>;
};

/** `Db` sobre un ejecutor ya dentro de una transacción: `transaccion` anidada no abre otra. */
export function dbSobre(ejecutor: Ejecutor): Db {
  const db: Db = {
    consultar: async <T>(sql: string, parametros?: readonly unknown[]) =>
      (await ejecutor.query(sql, parametros)).rows as T[],
    una: async <T>(sql: string, parametros?: readonly unknown[]) =>
      (await ejecutor.query(sql, parametros)).rows[0] as T | undefined,
    ejecutar: async (sql, parametros) => {
      const resultado = await ejecutor.query(sql, parametros);
      return { filas: resultado.rows, cantidad: resultado.cantidad };
    },
    transaccion: (fn) => fn(db),
  };
  return db;
}
