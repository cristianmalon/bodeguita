import "server-only";

/**
 * Acceso sin contraseña para una demo con datos inventados: solo con DEMO_ACCESO_SIN_CLAVE=true.
 * Por defecto está apagado; nunca lo actives en una base con datos reales.
 */
export function accesoSinClaveHabilitado(): boolean {
  return process.env.DEMO_ACCESO_SIN_CLAVE?.trim() === "true";
}
