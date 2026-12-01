"use client";

import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Repositorio con el código fuente y la documentación del proyecto. */
export const URL_REPOSITORIO = "https://github.com/cristianmalon/bodeguita";

/**
 * Pie de página con el autor y el enlace al código. En la caja deja espacio para la barra fija
 * de "Total / Cobrar", que si no taparía el pie.
 */
export function PieAutor() {
  const ruta = usePathname();
  return (
    <footer className={cn("px-4 pt-2 pb-6 text-center text-sm text-muted-foreground", ruta?.startsWith("/caja") && "pb-28")}>
      Desarrollado por{" "}
      <a
        href={URL_REPOSITORIO}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
      >
        Cristian Malón
        <span className="sr-only"> (código fuente y documentación en GitHub, se abre en otra pestaña)</span>
      </a>
    </footer>
  );
}
