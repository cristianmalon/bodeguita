import { redirect } from "next/navigation";
import { Info, Store } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { obtenerUsuarioActual } from "@/servidor/web/sesion";
import { FormularioLogin } from "./formulario-login";

export const dynamic = "force-dynamic";

export default async function PaginaLogin() {
  if (await obtenerUsuarioActual()) redirect("/caja");
  const demo = process.env.DEMO_LOGIN === "true";

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-8">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-2xl font-bold text-primary">
            <Store aria-hidden className="size-6" />
            <h1>Bodeguita</h1>
          </CardTitle>
          <CardDescription>Inicia sesión para usar la caja.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {demo && (
            <p className="flex items-start gap-2 rounded-lg border border-warning bg-warning-muted px-3 py-2 text-sm text-warning-foreground">
              <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
              Entorno de demostración: usa los usuarios de prueba configurados en tu archivo .env.local.
            </p>
          )}
          <FormularioLogin />
        </CardContent>
      </Card>
    </main>
  );
}
