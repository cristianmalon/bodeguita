import type { DefinicionHerramienta } from "./modelo";

/** Esquemas estrictos de las cinco consultas de solo lectura (design D2 y D4). */
const fecha = (que: string) => ({ type: "string", description: `${que}, fecha calendario de Lima con formato AAAA-MM-DD.` });
const periodo = { desde: fecha("Primer día del periodo"), hasta: fecha("Último día del periodo (incluido, no posterior a hoy)") };

const objeto = (properties: Record<string, unknown>): DefinicionHerramienta["input_schema"] => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

export const HERRAMIENTAS: DefinicionHerramienta[] = [
  {
    name: "mas_vendidos",
    description:
      "Productos más vendidos de un periodo (máximo 31 días), ordenados por importe vendido. Devuelve nombre, importe ya formateado y cantidad con su unidad. Si sinDatos es true, no hubo ventas.",
    strict: true,
    input_schema: objeto({ ...periodo, limite: { type: "integer", description: "Cuántos productos devolver, de 1 a 10." } }),
  },
  {
    name: "ventas_por_hora",
    description:
      "Número de ventas e importe por cada hora del día en hora de Lima (24 franjas), sumando todos los días del periodo (máximo 31 días). Si sinDatos es true, no hubo ventas.",
    strict: true,
    input_schema: objeto(periodo),
  },
  {
    name: "ventas_por_rango",
    description:
      "Total vendido, número de ventas, totales por método de pago y por día en un periodo (máximo 31 días). Los montos vienen formateados. Si sinDatos es true, no hubo ventas.",
    strict: true,
    input_schema: objeto(periodo),
  },
  {
    name: "stock_bajo",
    description: "Productos activos con stock igual o menor a su stock mínimo, con su stock y su mínimo. Si sinDatos es true, ninguno.",
    strict: true,
    input_schema: objeto({}),
  },
  {
    name: "ganancia",
    description:
      "Ganancia del periodo (máximo 31 días): ventas menos el costo guardado al vender. El monto viene formateado. Si sinDatos es true, no hubo ventas.",
    strict: true,
    input_schema: objeto(periodo),
  },
];
