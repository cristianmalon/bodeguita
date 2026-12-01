"use client";

import { useActionState } from "react";
import { ShoppingCart, UserCog } from "lucide-react";
import { MensajeError } from "@/components/mensajes";
import { Button } from "@/components/ui/button";
import { entrarSinClave } from "./acciones";

/** Botones de la demo: entrar como dueño o como vendedor, sin contraseña (DEMO_ACCESO_SIN_CLAVE=true). */
export function AccesoDemo() {
  const [estado, accion, pendiente] = useActionState(entrarSinClave, {});

  return (
    <form action={accion} className="space-y-3" aria-label="Acceso de demostración">
      <div className="grid gap-3">
        <Button type="submit" name="rol" value="dueno" size="lg" disabled={pendiente} className="w-full">
          <UserCog aria-hidden className="size-5" />
          Entrar como dueño
        </Button>
        <Button type="submit" name="rol" value="vendedor" size="lg" variant="outline" disabled={pendiente} className="w-full">
          <ShoppingCart aria-hidden className="size-5" />
          Entrar como vendedor
        </Button>
      </div>
      {estado.error && <MensajeError>{estado.error}</MensajeError>}
    </form>
  );
}
