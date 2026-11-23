import { ErrorNegocio } from "./errores";

/** Monto máximo aceptado al ingresar un precio o costo: S/ 99 999,99. */
const MAXIMO_CENTIMOS = 9_999_999;

/**
 * Convierte un monto escrito por el usuario ("4,20", "4.2", "S/ 12") a céntimos enteros.
 * No pasa por números de punto flotante y nunca redondea: más de 2 decimales es un error.
 */
export function parsearMonto(texto: unknown, campo = "monto"): number {
  const limpio = String(texto ?? "")
    .trim()
    .replace(/^S\/\s*/i, "");
  if (limpio === "") throw new ErrorNegocio(`Ingresa el ${campo}`);
  if (limpio.startsWith("-")) throw new ErrorNegocio(`El ${campo} no puede ser negativo`);

  const partes = /^(\d+)(?:[.,](\d+))?$/.exec(limpio);
  if (!partes) throw new ErrorNegocio(`El ${campo} no es un número válido`);

  const decimales = partes[2] ?? "";
  if (decimales.length > 2) throw new ErrorNegocio("Ingresa el monto con hasta 2 decimales");

  const centimos = Number(partes[1]) * 100 + Number(decimales.padEnd(2, "0"));
  if (!Number.isSafeInteger(centimos) || centimos > MAXIMO_CENTIMOS) {
    throw new ErrorNegocio(`El ${campo} es demasiado grande`);
  }
  return centimos;
}

/** Formatea céntimos como "S/ 1 234,56" (coma decimal, espacio como separador de miles). */
export function formatearSoles(centimos: number): string {
  const negativo = centimos < 0;
  const absoluto = Math.abs(Math.trunc(centimos));
  const entero = Math.floor(absoluto / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const decimales = String(absoluto % 100).padStart(2, "0");
  return `${negativo ? "-" : ""}S/ ${entero},${decimales}`;
}

/** Muestra céntimos en el formato de entrada de un formulario ("4,20"). */
export function centimosATexto(centimos: number): string {
  return `${Math.floor(centimos / 100)},${String(centimos % 100).padStart(2, "0")}`;
}
