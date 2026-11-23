"use client";

import { useActionState } from "react";
import type { EstadoFormulario } from "@/servidor/web/resultado";

type Valores = {
  nombre: string;
  unidad: "unidad" | "kg";
  precio: string;
  costo: string;
  stockMinimo: string;
  activo: boolean;
};

type Props = {
  accion: (previo: EstadoFormulario, formulario: FormData) => Promise<EstadoFormulario>;
  valores?: Valores;
  modo: "crear" | "editar";
};

const claseCampo = "mt-1 w-full rounded-lg border border-stone-300 px-3 py-2";

export function FormularioProducto({ accion, valores, modo }: Props) {
  const [estado, enviar, pendiente] = useActionState(accion, {});

  return (
    <form action={enviar} className="grid gap-4 sm:grid-cols-2">
      <label className="block sm:col-span-2">
        <span className="text-sm font-medium">Nombre</span>
        <input name="nombre" required maxLength={80} defaultValue={valores?.nombre} className={claseCampo} />
      </label>
      <label className="block">
        <span className="text-sm font-medium">Unidad de medida</span>
        <select name="unidad" defaultValue={valores?.unidad ?? "unidad"} className={claseCampo}>
          <option value="unidad">Por unidad</option>
          <option value="kg">Por kg</option>
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-medium">Stock mínimo</span>
        <input name="stockMinimo" required inputMode="decimal" defaultValue={valores?.stockMinimo ?? "0"} className={claseCampo} />
      </label>
      <label className="block">
        <span className="text-sm font-medium">Precio de venta (S/)</span>
        <input name="precio" required inputMode="decimal" placeholder="4,20" defaultValue={valores?.precio} className={claseCampo} />
      </label>
      <label className="block">
        <span className="text-sm font-medium">Costo (S/)</span>
        <input name="costo" required inputMode="decimal" placeholder="3,50" defaultValue={valores?.costo} className={claseCampo} />
      </label>
      {modo === "crear" ? (
        <label className="block">
          <span className="text-sm font-medium">Stock inicial</span>
          <input name="stockInicial" required inputMode="decimal" defaultValue="0" className={claseCampo} />
        </label>
      ) : (
        <label className="flex items-center gap-2 self-end pb-2">
          <input type="checkbox" name="activo" defaultChecked={valores?.activo ?? true} />
          <span className="text-sm font-medium">Activo (se puede vender)</span>
        </label>
      )}
      <p className="text-xs text-stone-500 sm:col-span-2">
        Para productos por kg, las cantidades admiten hasta 3 decimales (gramos). Los productos por unidad usan números enteros.
        {modo === "editar" && " El stock solo se cambia con un ajuste."}
      </p>
      {estado.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">
          {estado.error}
        </p>
      )}
      {estado.exito && (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 sm:col-span-2">
          {estado.exito}
        </p>
      )}
      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={pendiente}
          className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
        >
          {modo === "crear" ? "Crear producto" : "Guardar cambios"}
        </button>
      </div>
    </form>
  );
}
