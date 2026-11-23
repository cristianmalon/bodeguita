import { ErrorNegocio } from "./errores";

export type TipoDocumento = "dni" | "ruc";

export const MENSAJE_DOCUMENTO_INVALIDO = "El documento debe ser un DNI de 8 dígitos o un RUC de 11 dígitos";

/** El cliente genérico "Cliente varios" siempre tiene id 1 (lo crea la migración 002). */
export const ID_CLIENTE_VARIOS = 1;

/**
 * DNI = exactamente 8 dígitos; RUC = exactamente 11. Se valida el texto tal cual llega:
 * espacios, guiones u otros caracteres lo invalidan (no se quitan).
 */
export function tipoDocumento(documento: string): TipoDocumento {
  if (/^\d{8}$/.test(documento)) return "dni";
  if (/^\d{11}$/.test(documento)) return "ruc";
  throw new ErrorNegocio(MENSAJE_DOCUMENTO_INVALIDO);
}

export function esRuc(documento: string | null | undefined): boolean {
  return typeof documento === "string" && /^\d{11}$/.test(documento);
}

/** "DNI 00000001" o, enmascarado, "DNI ••••0001" (solo los 4 últimos dígitos). */
export function etiquetaDocumento(documento: string, enmascarar: boolean): string {
  const prefijo = tipoDocumento(documento) === "dni" ? "DNI" : "RUC";
  return enmascarar ? `${prefijo} ••••${documento.slice(-4)}` : `${prefijo} ${documento}`;
}
