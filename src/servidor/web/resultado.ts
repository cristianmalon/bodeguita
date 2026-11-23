/** Respuesta de toda server action. Este archivo solo tiene tipos: se puede importar desde el cliente. */
export type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };

/** Estado de un formulario manejado con useActionState. */
export type EstadoFormulario = { error?: string; exito?: string; version?: number };
