"use client";

import { useActionState } from "react";
import type { EstadoFormulario } from "@/servidor/web/resultado";

type Props = {
  accion: (previo: EstadoFormulario, formulario: FormData) => Promise<EstadoFormulario>;
  unidad: "unidad" | "kg";
};

export function FormularioAjuste({ accion, unidad }: Props) {
  const [estado, enviar, pendiente] = useActionState(accion, { version: 0 });

  return (
    // La key cambia tras cada ajuste exitoso para limpiar el formulario.
    <form key={estado.version} action={enviar} className="space-y-3">
      <label className="block">
        <span className="text-sm font-medium">Cantidad ({unidad === "kg" ? "kg, con signo" : "unidades, con signo"})</span>
        <input
          name="cantidad"
          required
          inputMode="decimal"
          placeholder={unidad === "kg" ? "+0,020 o -0,300" : "+5 o -2"}
          className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
        />
      </label>
      <label className="block">
        <span className="text-sm font-medium">Motivo</span>
        <input
          name="motivo"
          required
          maxLength={200}
          placeholder="Diferencia de balanza, merma, reposición…"
          className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
        />
      </label>
      {estado.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {estado.error}
        </p>
      )}
      {estado.exito && (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {estado.exito}
        </p>
      )}
      <button
        type="submit"
        disabled={pendiente}
        className="rounded-lg bg-stone-800 px-4 py-2 font-semibold text-white hover:bg-stone-900 disabled:opacity-60"
      >
        Registrar ajuste
      </button>
    </form>
  );
}
