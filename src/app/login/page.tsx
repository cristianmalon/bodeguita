import { redirect } from "next/navigation";
import { obtenerUsuarioActual } from "@/servidor/web/sesion";
import { FormularioLogin } from "./formulario-login";

export const dynamic = "force-dynamic";

export default async function PaginaLogin() {
  if (await obtenerUsuarioActual()) redirect("/caja");
  const demo = process.env.DEMO_LOGIN === "true";

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold">Bodeguita</h1>
        <p className="mb-6 text-sm text-stone-600">Inicia sesión para usar la caja.</p>
        {demo && (
          <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Entorno de demostración: usa los usuarios de prueba configurados en tu archivo .env.local.
          </p>
        )}
        <FormularioLogin />
      </div>
    </main>
  );
}
