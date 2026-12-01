/**
 * ¿La cadena de conexión apunta a esta máquina? La usan el TLS de la app (sin TLS en local)
 * y los scripts que solo pueden correr contra una base local (design D8).
 * Nunca muestra la cadena: solo responde sí o no.
 */
const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** Host de una cadena `postgres://` o `postgresql://`, o null si no se puede leer. */
export function hostDe(cadena: string | undefined | null): string | null {
  const texto = (cadena ?? "").trim();
  if (!texto) return null;
  try {
    const url = new URL(texto);
    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") return null;
    return url.hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

/** true solo si la cadena apunta a localhost, 127.0.0.1 o ::1. Vacía, inválida o remota: false. */
export function esHostLocalDb(cadena: string | undefined | null): boolean {
  const host = hostDe(cadena);
  return host !== null && HOSTS_LOCALES.has(host);
}
