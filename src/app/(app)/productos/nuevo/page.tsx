import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { esCodigoBarras } from "@/servidor/servicios/productos";
import { exigirUsuarioPagina } from "@/servidor/web/sesion";
import { SinPermiso } from "../../sin-permiso";
import { crearProductoAccion } from "../acciones";
import { FormularioProducto } from "../formulario-producto";

export default async function PaginaNuevoProducto({ searchParams }: { searchParams: Promise<{ codigo?: string }> }) {
  const usuario = await exigirUsuarioPagina();
  if (usuario.rol !== "dueno") return <SinPermiso />;
  // Solo se precarga un código con formato válido (8 a 14 dígitos); cualquier otro valor se ignora.
  const codigo = (await searchParams).codigo;
  const codigoInicial = esCodigoBarras(codigo) ? codigo : undefined;

  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/productos" className={buttonVariants({ variant: "ghost", className: "-ml-3" })}>
        <ArrowLeft aria-hidden />
        Volver a productos
      </Link>
      <h1 className="text-2xl font-semibold">Nuevo producto</h1>
      <Card>
        <CardContent>
          <FormularioProducto accion={crearProductoAccion} modo="crear" codigoInicial={codigoInicial} />
        </CardContent>
      </Card>
    </div>
  );
}
