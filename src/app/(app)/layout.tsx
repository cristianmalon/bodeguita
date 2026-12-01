import Link from "next/link";
import { LogOut, Store } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { PieAutor } from "@/components/pie-autor";
import { exigirUsuarioPagina } from "@/servidor/web/sesion";
import { cerrarSesion } from "./acciones-sesion";

export const dynamic = "force-dynamic";

const NOMBRE_ROL = { dueno: "Dueño", vendedor: "Vendedor" } as const;

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const usuario = await exigirUsuarioPagina();
  const enlaces = [
    { href: "/caja", texto: "Caja" },
    ...(usuario.rol === "dueno" ? [{ href: "/productos", texto: "Productos" }] : []),
    { href: "/resumen", texto: "Resumen del día" },
  ];

  return (
    <div className="min-h-screen">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
          <span className="flex items-center gap-2 text-lg font-bold text-primary">
            <Store aria-hidden className="size-5" />
            Bodeguita
          </span>
          <nav
            aria-label="Principal"
            className="order-last -mx-1 flex w-full gap-1 overflow-x-auto md:order-none md:mx-0 md:w-auto md:flex-1"
          >
            {enlaces.map((enlace) => (
              <Link key={enlace.href} href={enlace.href} className={buttonVariants({ variant: "ghost" })}>
                {enlace.texto}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <span className="hidden min-w-0 items-center gap-2 text-sm text-muted-foreground sm:flex">
              <span className="truncate">{usuario.nombre}</span>
            </span>
            <Badge variant="secondary">{NOMBRE_ROL[usuario.rol]}</Badge>
            <form action={cerrarSesion}>
              <Button type="submit" variant="outline">
                <LogOut aria-hidden />
                Cerrar sesión
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      <PieAutor />
    </div>
  );
}
