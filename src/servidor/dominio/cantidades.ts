import { ErrorNegocio } from "./errores";

export const UNIDADES = ["unidad", "kg"] as const;
export type Unidad = (typeof UNIDADES)[number];

/** Todas las cantidades se guardan en milésimas: 1 unidad = 1000, 0,750 kg = 750. */
export const ESCALA = 1000;

/** Cantidad máxima en una sola operación: 100 000 unidades o kg. */
const MAXIMO_MILESIMAS = 100_000 * ESCALA;

export function esUnidad(valor: unknown): valor is Unidad {
  return typeof valor === "string" && (UNIDADES as readonly string[]).includes(valor);
}

type OpcionesCantidad = { permitirCero?: boolean; campo?: string };

/**
 * Convierte una cantidad escrita por el usuario a milésimas según la unidad del producto.
 * Productos por unidad: solo enteros. Productos por kg: hasta 3 decimales (gramos).
 * Nunca redondea: si sobran decimales, rechaza la cantidad.
 */
export function parsearCantidad(texto: unknown, unidad: Unidad, opciones: OpcionesCantidad = {}): number {
  const campo = opciones.campo ?? "cantidad";
  const limpio = String(texto ?? "").trim();
  if (limpio === "") throw new ErrorNegocio(`Ingresa la ${campo}`);
  if (limpio.startsWith("-")) throw new ErrorNegocio(`La ${campo} no puede ser negativa`);

  const partes = /^(\d+)(?:[.,](\d+))?$/.exec(limpio);
  if (!partes) throw new ErrorNegocio(`La ${campo} no es un número válido`);

  const entero = Number(partes[1]);
  const decimales = partes[2] ?? "";
  let milesimas: number;

  if (unidad === "unidad") {
    if (/[1-9]/.test(decimales)) throw new ErrorNegocio("Este producto se vende por unidades enteras");
    milesimas = entero * ESCALA;
  } else {
    if (decimales.length > 3) throw new ErrorNegocio("Usa como máximo 3 decimales (gramos)");
    milesimas = entero * ESCALA + Number(decimales.padEnd(3, "0"));
  }

  if (!Number.isSafeInteger(milesimas) || milesimas > MAXIMO_MILESIMAS) {
    throw new ErrorNegocio(`La ${campo} es demasiado grande`);
  }
  if (milesimas === 0 && !opciones.permitirCero) {
    throw new ErrorNegocio(`La ${campo} debe ser mayor que cero`);
  }
  return milesimas;
}

/** Como parsearCantidad, pero acepta signo (+ o -) para ajustes de stock. */
export function parsearDelta(texto: unknown, unidad: Unidad): number {
  const limpio = String(texto ?? "").trim();
  const negativo = limpio.startsWith("-");
  const sinSigno = limpio.replace(/^[+-]\s*/, "");
  if (/^0*(?:[.,]0*)?$/.test(sinSigno) && /\d/.test(sinSigno)) {
    throw new ErrorNegocio("La cantidad del ajuste no puede ser cero");
  }
  const milesimas = parsearCantidad(sinSigno, unidad, { campo: "cantidad del ajuste" });
  return negativo ? -milesimas : milesimas;
}

/**
 * Tope de una cantidad al stock disponible (ayuda de interfaz: el servidor valida de nuevo al cobrar).
 * Devuelve la cantidad permitida y si hubo que recortarla.
 */
export function limitarAlStock(milesimas: number, stockMilesimas: number): { milesimas: number; recortada: boolean } {
  const tope = Math.max(0, stockMilesimas);
  return milesimas > tope ? { milesimas: tope, recortada: true } : { milesimas, recortada: false };
}

/** Formatea milésimas: "0,480 kg" para kg y "3" para unidades. */
export function formatearCantidad(milesimas: number, unidad: Unidad): string {
  const signo = milesimas < 0 ? "-" : "";
  const absoluto = Math.abs(milesimas);
  if (unidad === "kg") {
    return `${signo}${Math.floor(absoluto / ESCALA)},${String(absoluto % ESCALA).padStart(3, "0")} kg`;
  }
  return `${signo}${absoluto / ESCALA}`;
}

/** Muestra milésimas en el formato de entrada de un formulario ("0,750" o "3"). */
export function milesimasATexto(milesimas: number, unidad: Unidad): string {
  return formatearCantidad(milesimas, unidad).replace(/ kg$/, "");
}

/**
 * Importe de una línea en céntimos: precio por cantidad, redondeado al céntimo
 * con la mitad hacia arriba. Solo aritmética entera (los valores son >= 0).
 */
export function importeLinea(precioCentimos: number, cantidadMilesimas: number): number {
  return Math.floor((precioCentimos * cantidadMilesimas + ESCALA / 2) / ESCALA);
}

/** Ganancia de una línea: subtotal menos el costo de la cantidad vendida, redondeado igual. */
export function gananciaLinea(subtotalCentimos: number, costoUnitarioCentimos: number, cantidadMilesimas: number): number {
  return subtotalCentimos - importeLinea(costoUnitarioCentimos, cantidadMilesimas);
}
