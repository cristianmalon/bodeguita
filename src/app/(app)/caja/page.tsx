import { obtenerDb } from "@/servidor/db/conexion";
import { productosFrecuentesParaCaja } from "@/servidor/servicios/productos";
import { cargarPagina } from "@/servidor/web/pagina";
import { exigirUsuarioPagina } from "@/servidor/web/sesion";
import { Caja } from "./caja";

export default async function PaginaCaja() {
  const usuario = await exigirUsuarioPagina();
  // Solo datos de caja (sin costo): productos más vendidos en los últimos 7 días.
  const frecuentes = await cargarPagina("caja", () => productosFrecuentesParaCaja(obtenerDb(), usuario));
  return <Caja frecuentes={frecuentes} />;
}
