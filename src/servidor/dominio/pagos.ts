export const METODOS_PAGO = ["efectivo", "yape", "plin", "tarjeta"] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

export const NOMBRES_METODO_PAGO: Record<MetodoPago, string> = {
  efectivo: "Efectivo",
  yape: "Yape",
  plin: "Plin",
  tarjeta: "Tarjeta",
};

export function esMetodoPago(valor: unknown): valor is MetodoPago {
  return typeof valor === "string" && (METODOS_PAGO as readonly string[]).includes(valor);
}
