import "server-only";
import { Pool, type PoolClient, type PoolConfig, types as tiposPg } from "pg";
import { dbSobre, type Db, type Ejecutor, type Fila } from "./tipos";
import { conversorPara } from "./valores";
import { opcionesTls } from "./tls";

export type { Db } from "./tipos";

/** Falta o es inválida una variable de conexión. El mensaje solo nombra la variable, nunca un valor. */
export class ErrorConfiguracionDb extends Error {
  readonly code = "CONFIGURACION_DB";
  constructor(readonly variable: string) {
    super(`Falta la variable de entorno ${variable}`);
    this.name = "ErrorConfiguracionDb";
  }
}

/** Lee una cadena de conexión del entorno. Si falta, registra el NOMBRE de la variable y lanza. */
export function cadenaDesdeEntorno(variable: string): string {
  const valor = process.env[variable]?.trim();
  if (!valor) {
    console.error("Falta una variable de entorno de la base", { variable });
    throw new ErrorConfiguracionDb(variable);
  }
  return valor;
}

/** Conversores de tipos para `pg` (int8, timestamptz y date; design D1). */
const tiposBodeguita = {
  getTypeParser: ((oid: number, formato?: "text" | "binary") =>
    conversorPara(oid) ?? tiposPg.getTypeParser(oid, formato)) as typeof tiposPg.getTypeParser,
};

/**
 * Pool pequeño para el pooler de Supabase en modo transacción (design D5): sin consultas con
 * nombre (no hay prepared statements con nombre) y sin estado de sesión.
 */
export function crearPool(cadena: string, opciones: { max: number }): Pool {
  const { cadena: limpia, ssl } = opcionesTls(cadena);
  const configuracion: PoolConfig = {
    connectionString: limpia,
    ssl,
    max: opciones.max,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    types: tiposBodeguita,
  };
  const pool = new Pool(configuracion);
  // Solo el código: el mensaje y el detalle de un error de Postgres pueden traer valores (design D7).
  pool.on("error", (error: Error & { code?: string }) => {
    console.error("Error en una conexión inactiva de la base", { codigo: error.code });
  });
  return pool;
}

function ejecutorDe(cliente: Pool | PoolClient): Ejecutor {
  return {
    async query(sql, parametros) {
      const resultado = await cliente.query<Fila>(sql, parametros as unknown[] | undefined);
      return { rows: resultado.rows, cantidad: resultado.rowCount ?? 0 };
    },
  };
}

/**
 * `Db` sobre un pool de `pg`. Con `soloLectura`, cada consulta y cada transacción corre dentro de
 * `BEGIN READ ONLY` (tercera barrera del asistente, además del rol y de default_transaction_read_only).
 */
export function crearDbPg(pool: Pool, opciones: { soloLectura?: boolean } = {}): Db {
  const inicio = opciones.soloLectura ? "BEGIN READ ONLY" : "BEGIN";

  async function transaccion<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    const cliente = await pool.connect();
    let falloAlCerrar: unknown;
    try {
      await cliente.query(inicio);
      try {
        const resultado = await fn(dbSobre(ejecutorDe(cliente)));
        await cliente.query("COMMIT");
        return resultado;
      } catch (error) {
        try {
          await cliente.query("ROLLBACK");
        } catch (errorRollback) {
          falloAlCerrar = errorRollback;
        }
        throw error;
      }
    } finally {
      // Si el ROLLBACK falló, la conexión se descarta en lugar de volver al pool.
      cliente.release(falloAlCerrar instanceof Error ? falloAlCerrar : undefined);
    }
  }

  if (opciones.soloLectura) {
    return {
      consultar: (sql, parametros) => transaccion((tx) => tx.consultar(sql, parametros)),
      una: (sql, parametros) => transaccion((tx) => tx.una(sql, parametros)),
      ejecutar: (sql, parametros) => transaccion((tx) => tx.ejecutar(sql, parametros)),
      transaccion,
    };
  }
  return { ...dbSobre(ejecutorDe(pool)), transaccion };
}

const global = globalThis as typeof globalThis & { __bodeguitaDb?: Db };

/**
 * Conexión de la app (rol bodeguita_app, DATABASE_URL), única por proceso.
 * No migra: el esquema solo cambia con Supabase CLI (design D8).
 */
export function obtenerDb(): Db {
  if (!global.__bodeguitaDb) {
    global.__bodeguitaDb = crearDbPg(crearPool(cadenaDesdeEntorno("DATABASE_URL"), { max: 3 }));
  }
  return global.__bodeguitaDb;
}
