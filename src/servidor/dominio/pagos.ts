/** "billetera" agrupa Yape y Plin (billetera digital). */
export const METODOS_PAGO = ["efectivo", "billetera", "tarjeta"] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

export const NOMBRES_METODO_PAGO: Record<MetodoPago, string> = {
  efectivo: "Efectivo",
  billetera: "Yape / Plin",
  tarjeta: "Tarjeta",
};

export function esMetodoPago(valor: unknown): valor is MetodoPago {
  return typeof valor === "string" && (METODOS_PAGO as readonly string[]).includes(valor);
}
