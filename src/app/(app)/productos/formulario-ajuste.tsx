"use client";

import { useActionState } from "react";
import { claseEtiqueta } from "@/components/campos";
import { MensajeError, MensajeExito } from "@/components/mensajes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EstadoFormulario } from "@/servidor/web/resultado";

type Props = {
  accion: (previo: EstadoFormulario, formulario: FormData) => Promise<EstadoFormulario>;
  unidad: "unidad" | "kg";
};

export function FormularioAjuste({ accion, unidad }: Props) {
  const [estado, enviar, pendiente] = useActionState(accion, { version: 0 });

  return (
    // La key cambia tras cada ajuste exitoso para limpiar el formulario.
    <form key={estado.version} action={enviar} className="space-y-4">
      <label className="block space-y-1.5">
        <span className={claseEtiqueta}>Cantidad ({unidad === "kg" ? "kg, con signo" : "unidades, con signo"})</span>
        <Input name="cantidad" required inputMode="decimal" placeholder={unidad === "kg" ? "+0,020 o -0,300" : "+5 o -2"} />
      </label>
      <label className="block space-y-1.5">
        <span className={claseEtiqueta}>Motivo</span>
        <Input name="motivo" required maxLength={200} placeholder="Diferencia de balanza, merma, reposición…" />
      </label>
      {estado.error && <MensajeError>{estado.error}</MensajeError>}
      {estado.exito && <MensajeExito>{estado.exito}</MensajeExito>}
      <Button type="submit" variant="secondary" disabled={pendiente} className="w-full border-input sm:w-auto">
        Registrar ajuste
      </Button>
    </form>
  );
}
