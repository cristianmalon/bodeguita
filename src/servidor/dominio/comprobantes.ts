/** Comprobante interno de la venta (sin numeración oficial ni validez tributaria). */
export const TIPOS_COMPROBANTE = ["boleta", "factura"] as const;
export type TipoComprobante = (typeof TIPOS_COMPROBANTE)[number];

export const NOMBRES_COMPROBANTE: Record<TipoComprobante, string> = {
  boleta: "Boleta",
  factura: "Factura",
};

export function esTipoComprobante(valor: unknown): valor is TipoComprobante {
  return typeof valor === "string" && (TIPOS_COMPROBANTE as readonly string[]).includes(valor);
}

export const MENSAJE_FACTURA_SIN_RUC = "La factura requiere un cliente con RUC";
