"use client";

import { useActionState } from "react";
import { claseEtiqueta, claseSelect } from "@/components/campos";
import { MensajeError, MensajeExito } from "@/components/mensajes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EstadoFormulario } from "@/servidor/web/resultado";

type Valores = {
  nombre: string;
  unidad: "unidad" | "kg";
  precio: string;
  costo: string;
  stockMinimo: string;
  codigoBarras: string;
  activo: boolean;
};

type Props = {
  accion: (previo: EstadoFormulario, formulario: FormData) => Promise<EstadoFormulario>;
  valores?: Valores;
  /** Código precargado (ya validado en el servidor) al llegar desde el aviso de la caja. */
  codigoInicial?: string;
  modo: "crear" | "editar";
};

export function FormularioProducto({ accion, valores, modo, codigoInicial }: Props) {
  const [estado, enviar, pendiente] = useActionState(accion, {});

  return (
    <form action={enviar} className="grid gap-4 sm:grid-cols-2">
      <label className="block space-y-1.5 sm:col-span-2">
        <span className={claseEtiqueta}>Nombre</span>
        <Input name="nombre" required maxLength={80} defaultValue={valores?.nombre} />
      </label>
      <label className="block space-y-1.5">
        <span className={claseEtiqueta}>Unidad de medida</span>
        <select name="unidad" defaultValue={valores?.unidad ?? "unidad"} className={claseSelect}>
          <option value="unidad">Por unidad</option>
          <option value="kg">Por kg</option>
        </select>
      </label>
      <label className="block space-y-1.5">
        <span className={claseEtiqueta}>Código de barras</span>
        <Input
          name="codigoBarras"
          inputMode="numeric"
          maxLength={14}
          placeholder="Opcional, de 8 a 14 dígitos"
          defaultValue={valores?.codigoBarras ?? codigoInicial ?? ""}
        />
      </label>
      <label className="block space-y-1.5">
        <span className={claseEtiqueta}>Stock mínimo</span>
        <Input name="stockMinimo" required inputMode="decimal" defaultValue={valores?.stockMinimo ?? "0"} />
      </label>
      <label className="block space-y-1.5">
        <span className={claseEtiqueta}>Precio de venta (S/)</span>
        <Input name="precio" required inputMode="decimal" placeholder="4,20" defaultValue={valores?.precio} />
      </label>
      <label className="block space-y-1.5">
        <span className={claseEtiqueta}>Costo (S/)</span>
        <Input name="costo" required inputMode="decimal" placeholder="3,50" defaultValue={valores?.costo} />
      </label>
      {modo === "crear" ? (
        <label className="block space-y-1.5">
          <span className={claseEtiqueta}>Stock inicial</span>
          <Input name="stockInicial" required inputMode="decimal" defaultValue="0" />
        </label>
      ) : (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 self-end">
          <input type="checkbox" name="activo" defaultChecked={valores?.activo ?? true} className="size-5 accent-primary" />
          <span className={claseEtiqueta}>Activo (se puede vender)</span>
        </label>
      )}
      <p className="text-xs text-muted-foreground sm:col-span-2">
        Para productos por kg, las cantidades admiten hasta 3 decimales (gramos). Los productos por unidad usan números enteros.
        {modo === "editar" && " El stock solo se cambia con un ajuste."}
      </p>
      {estado.error && <MensajeError className="sm:col-span-2">{estado.error}</MensajeError>}
      {estado.exito && <MensajeExito className="sm:col-span-2">{estado.exito}</MensajeExito>}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pendiente} className="w-full sm:w-auto">
          {modo === "crear" ? "Crear producto" : "Guardar cambios"}
        </Button>
      </div>
    </form>
  );
}
