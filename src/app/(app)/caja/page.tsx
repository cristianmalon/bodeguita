import { exigirUsuarioPagina } from "@/servidor/web/sesion";
import { Caja } from "./caja";

export default async function PaginaCaja() {
  await exigirUsuarioPagina();
  return <Caja />;
}
