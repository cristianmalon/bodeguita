import "server-only";

/**
 * Registro de errores inesperados SIN datos personales: nunca se escribe el mensaje del error,
 * su stack ni los argumentos de la acción (podrían contener nombres o documentos de clientes).
 * Solo se registra qué acción falló, el tipo de error y su código, si lo tiene.
 */
export function registrarErrorInesperado(accion: string, error: unknown): void {
  const nombre = error instanceof Error ? error.name : typeof error;
  const codigo =
    error && typeof error === "object" && "code" in error && typeof (error as { code: unknown }).code === "string"
      ? (error as { code: string }).code
      : undefined;
  console.error("Error inesperado en una acción", { accion, error: nombre, codigo });
}
