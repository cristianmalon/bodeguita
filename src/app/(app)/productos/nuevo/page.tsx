import Link from "next/link";
import { exigirUsuarioPagina } from "@/servidor/web/sesion";
import { SinPermiso } from "../../sin-permiso";
import { crearProductoAccion } from "../acciones";
import { FormularioProducto } from "../formulario-producto";

export default async function PaginaNuevoProducto() {
  const usuario = await exigirUsuarioPagina();
  if (usuario.rol !== "dueno") return <SinPermiso />;

  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/productos" className="text-sm text-emerald-800 hover:underline">
        ← Volver a productos
      </Link>
      <h1 className="text-xl font-semibold">Nuevo producto</h1>
      <div className="rounded-xl border border-stone-200 bg-white p-4">
        <FormularioProducto accion={crearProductoAccion} modo="crear" />
      </div>
    </div>
  );
}
