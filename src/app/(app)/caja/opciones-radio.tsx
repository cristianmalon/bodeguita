"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

type Opcion<T extends string> = { valor: T; etiqueta: React.ReactNode; detalle?: React.ReactNode };

/**
 * Grupo de radios nativos con estilo de botón. El radio marcado se anuncia como tal a los lectores
 * de pantalla y se ve relleno con una marca ✓ (no depende solo del color).
 */
export function OpcionesRadio<T extends string>({
  leyenda,
  nombre,
  opciones,
  valor,
  onCambio,
  columnas = 3,
}: {
  leyenda: string;
  nombre: string;
  opciones: Opcion<T>[];
  valor: T | null;
  onCambio: (valor: T) => void;
  columnas?: 1 | 2 | 3;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{leyenda}</legend>
      <div className={cn("grid gap-2", columnas === 3 ? "grid-cols-3" : columnas === 2 ? "grid-cols-2" : "grid-cols-1")}>
        {opciones.map((opcion) => (
          <label
            key={opcion.valor}
            className={cn(
              "flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-input bg-card px-3 py-1.5 text-center text-sm font-medium transition-colors hover:bg-muted",
              "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
              "has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-checked:hover:bg-primary",
              columnas === 1 && "justify-start text-left",
            )}
          >
            <input
              type="radio"
              name={nombre}
              value={opcion.valor}
              checked={valor === opcion.valor}
              onChange={() => onCambio(opcion.valor)}
              className="sr-only"
            />
            {valor === opcion.valor && <Check aria-hidden className="size-4 shrink-0" />}
            <span className="min-w-0">
              <span className="block">{opcion.etiqueta}</span>
              {opcion.detalle && <span className="block text-xs font-normal opacity-80">{opcion.detalle}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
