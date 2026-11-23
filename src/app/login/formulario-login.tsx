"use client";

import { useActionState } from "react";
import { claseEtiqueta } from "@/components/campos";
import { MensajeError } from "@/components/mensajes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { iniciarSesion } from "./acciones";

export function FormularioLogin() {
  const [estado, accion, pendiente] = useActionState(iniciarSesion, {});

  return (
    <form action={accion} className="space-y-4">
      <label className="block space-y-1.5">
        <span className={claseEtiqueta}>Correo</span>
        <Input name="correo" type="email" required autoComplete="username" />
      </label>
      <label className="block space-y-1.5">
        <span className={claseEtiqueta}>Contraseña</span>
        <Input name="contrasena" type="password" required autoComplete="current-password" />
      </label>
      {estado.error && <MensajeError>{estado.error}</MensajeError>}
      <Button type="submit" size="lg" disabled={pendiente} className="w-full">
        {pendiente ? "Ingresando…" : "Ingresar"}
      </Button>
    </form>
  );
}
