import { BarChart3 } from "lucide-react";
import type { Grafico } from "@/servidor/asistente/graficos";

/**
 * Gráficos de barras de una respuesta del asistente. Los datos vienen del servidor (de las consultas,
 * no del modelo) y se dibujan con texto y bloques: sin HTML del servidor ni librerías de gráficos.
 * Cada barra lleva su valor escrito, así el gráfico se entiende también sin verlo.
 */
export function GraficosAsistente({ graficos }: { graficos: Grafico[] }) {
  if (graficos.length === 0) return null;
  return (
    <div data-testid="graficos-asistente" className="grid gap-4 md:grid-cols-2">
      {graficos.map((g) => (
        <GraficoBarras key={g.id} grafico={g} />
      ))}
    </div>
  );
}

function GraficoBarras({ grafico }: { grafico: Grafico }) {
  const maximo = Math.max(...grafico.barras.map((b) => Math.max(b.valor, b.referencia ?? 0)), 0) || 1;
  const conReferencia = grafico.barras.some((b) => b.referencia !== undefined);

  return (
    <figure className="rounded-lg border bg-card p-3">
      <figcaption className="mb-3 flex items-center gap-2 text-sm font-medium">
        <BarChart3 aria-hidden className="size-4 text-primary" />
        {grafico.titulo}
      </figcaption>
      <ul className="space-y-2.5">
        {grafico.barras.map((b, i) => {
          const ancho = Math.max((b.valor / maximo) * 100, b.valor > 0 ? 2 : 0);
          const bajo = b.referencia !== undefined && b.valor <= b.referencia;
          return (
            <li key={`${b.etiqueta}-${i}`} className="text-xs">
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <span className="truncate font-medium text-foreground">{b.etiqueta}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {b.texto}
                  {b.textoReferencia && ` · ${b.textoReferencia}`}
                </span>
              </div>
              <div className="relative h-3 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className={bajo ? "h-full rounded-full bg-warning" : "h-full rounded-full bg-primary"} style={{ width: `${ancho}%` }} />
                {b.referencia !== undefined && (
                  <div className="absolute inset-y-0 w-0.5 bg-foreground/70" style={{ left: `calc(${(b.referencia / maximo) * 100}% - 1px)` }} />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {conReferencia && <p className="mt-3 text-xs text-muted-foreground">La raya marca el stock mínimo de cada producto.</p>}
    </figure>
  );
}
