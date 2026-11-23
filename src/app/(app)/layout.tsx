import Link from "next/link";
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
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <span className="text-lg font-bold text-emerald-800">Bodeguita</span>
          <nav className="flex flex-1 flex-wrap gap-1">
            {enlaces.map((enlace) => (
              <Link
                key={enlace.href}
                href={enlace.href}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100"
              >
                {enlace.texto}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-stone-600">
              {usuario.nombre} · {NOMBRE_ROL[usuario.rol]}
            </span>
            <form action={cerrarSesion}>
              <button type="submit" className="rounded-lg border border-stone-300 px-3 py-1.5 hover:bg-stone-100">
                Cerrar sesión
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
