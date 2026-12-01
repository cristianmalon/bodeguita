/** Protección de los scripts destructivos o solo locales (design D8). La lógica vive en src/servidor/db/host.ts. */
export { esHostLocalDb as esHostLocal, hostDe } from "../../src/servidor/db/host";

/** Usuario y contraseña de una cadena. El rol se toma antes del punto (el pooler usa "rol.proyecto"). */
export function credencialesDe(cadena: string): { rol: string; contrasena: string } {
  const url = new URL(cadena);
  return {
    rol: decodeURIComponent(url.username).split(".")[0],
    contrasena: decodeURIComponent(url.password),
  };
}
