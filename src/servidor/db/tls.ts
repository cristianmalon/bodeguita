import fs from "node:fs";
import path from "node:path";
import { esHostLocalDb } from "./host";

/**
 * Certificado raíz PÚBLICO de Supabase (no es un secreto), descargado de la consola del proyecto
 * (Database Settings → SSL Configuration). next.config.ts lo incluye en el despliegue.
 */
export const RUTA_CA_SUPABASE = path.join(process.cwd(), "certs", "supabase-ca.crt");

export type OpcionesTls = { cadena: string; ssl: false | { rejectUnauthorized: true; ca?: string } };

/**
 * TLS de la conexión (design D5). En local (Supabase CLI) no hay TLS. En remoto se verifica el
 * certificado contra el CA de Supabase: nunca `rejectUnauthorized: false`. Sin el archivo del CA,
 * la conexión remota falla al verificar, en vez de conectarse sin verificar.
 * Los parámetros ssl* de la cadena se quitan, porque en `pg` pisarían esta configuración.
 */
export function opcionesTls(cadena: string, rutaCa: string = RUTA_CA_SUPABASE): OpcionesTls {
  const url = new URL(cadena);
  for (const parametro of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "uselibpqcompat"]) {
    url.searchParams.delete(parametro);
  }
  const limpia = url.toString();
  if (esHostLocalDb(cadena)) return { cadena: limpia, ssl: false };
  const ca = fs.existsSync(rutaCa) ? fs.readFileSync(rutaCa, "utf8") : undefined;
  return { cadena: limpia, ssl: ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true } };
}
