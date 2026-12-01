/**
 * Reconocer errores de Postgres por su código SQLSTATE y el NOMBRE de la restricción (design D7).
 * Nunca por el texto del mensaje ni por `detail`, que traen valores (por ejemplo, un documento).
 */
type ErrorPg = { code?: unknown; constraint?: unknown };

function comoErrorPg(error: unknown): ErrorPg | undefined {
  return error && typeof error === "object" ? (error as ErrorPg) : undefined;
}

/** Violación de unicidad (23505) de la restricción o índice indicado. */
export function esViolacionUnica(error: unknown, restriccion: string): boolean {
  const e = comoErrorPg(error);
  return e?.code === "23505" && e.constraint === restriccion;
}
