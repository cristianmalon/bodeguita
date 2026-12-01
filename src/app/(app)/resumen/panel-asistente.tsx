"use client";

import { Bot, Sparkles } from "lucide-react";
import { useId, useRef, useState } from "react";
import { MensajeError } from "@/components/mensajes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  MAX_CARACTERES_PREGUNTA,
  PERIODOS_REPORTE,
  PREGUNTAS_RAPIDAS,
  type EntradaAsistente,
  type IdPreguntaRapida,
  type PeriodoReporte,
} from "@/servidor/asistente/entrada";
import { OpcionesRadio } from "../caja/opciones-radio";
import { preguntarAsistenteAccion } from "./acciones";
import { GraficosAsistente } from "./graficos-asistente";
import type { Grafico } from "@/servidor/asistente/graficos";

/**
 * Panel del asistente (solo se monta para el dueño). La respuesta se muestra como TEXTO: React
 * escapa todo y no se interpreta HTML ni enlaces (design D5). Sin historial: cada respuesta
 * reemplaza a la anterior.
 */
export function PanelAsistente({ restantesIniciales }: { restantesIniciales: number }) {
  const [respuesta, setRespuesta] = useState<string | null>(null);
  const [graficos, setGraficos] = useState<Grafico[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [restantes, setRestantes] = useState(restantesIniciales);
  const [pendiente, setPendiente] = useState(false);
  const [texto, setTexto] = useState("");
  const [periodo, setPeriodo] = useState<PeriodoReporte>("hoy");
  // Bloquea el segundo clic antes de que React vuelva a renderizar con `disabled`.
  const enCurso = useRef(false);
  const idTitulo = useId();
  const idContador = useId();

  async function enviar(entrada: EntradaAsistente) {
    if (enCurso.current) return;
    enCurso.current = true;
    setPendiente(true);
    setError(null);
    setRespuesta(null);
    setGraficos([]);
    try {
      const r = await preguntarAsistenteAccion(entrada);
      if (!r.ok) setError(r.error);
      else {
        setRestantes(r.datos.restantes);
        if ("error" in r.datos) setError(r.datos.error);
        else {
          setRespuesta(r.datos.respuesta);
          setGraficos(r.datos.graficos ?? []);
        }
      }
    } catch {
      setError("No se pudo contactar al servidor. Intenta de nuevo.");
    } finally {
      enCurso.current = false;
      setPendiente(false);
    }
  }

  const caracteres = [...texto.trim()].length;

  return (
    <section aria-labelledby={idTitulo}>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={idTitulo} className="flex items-center gap-2">
              <Bot aria-hidden className="size-5" />
              Asistente
            </h2>
            <span data-testid="preguntas-restantes" className="text-sm font-normal text-muted-foreground">
              Preguntas restantes hoy: {restantes}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {(Object.entries(PREGUNTAS_RAPIDAS) as [IdPreguntaRapida, string][]).map(([id, etiqueta]) => (
              <Button key={id} type="button" variant="outline" disabled={pendiente} className="h-auto whitespace-normal" onClick={() => enviar({ tipo: "rapida", id })}>
                {etiqueta}
              </Button>
            ))}
          </div>

          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void enviar({ tipo: "libre", texto });
            }}
          >
            <label htmlFor={`${idTitulo}-pregunta`} className="text-sm font-medium">
              Pregunta para el asistente
            </label>
            <textarea
              id={`${idTitulo}-pregunta`}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={2}
              aria-describedby={idContador}
              placeholder="Por ejemplo: ¿qué se vendió más ayer?"
              className={cn(
                "block min-h-11 w-full rounded-lg border border-input bg-card px-3 py-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30",
                caracteres > MAX_CARACTERES_PREGUNTA && "border-destructive",
              )}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span id={idContador} className={cn("text-xs text-muted-foreground", caracteres > MAX_CARACTERES_PREGUNTA && "text-destructive")}>
                {caracteres}/{MAX_CARACTERES_PREGUNTA} caracteres
              </span>
              <Button type="submit" disabled={pendiente}>
                Preguntar
              </Button>
            </div>
          </form>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="sm:min-w-72">
              <OpcionesRadio
                leyenda="Periodo del reporte"
                nombre="periodo-reporte"
                columnas={2}
                valor={periodo}
                onCambio={setPeriodo}
                opciones={(Object.entries(PERIODOS_REPORTE) as [PeriodoReporte, string][]).map(([valor, etiqueta]) => ({ valor, etiqueta }))}
              />
            </div>
            <Button type="button" variant="secondary" disabled={pendiente} onClick={() => enviar({ tipo: "reporte", periodo })}>
              <Sparkles aria-hidden data-icon="inline-start" />
              Reporte con IA
            </Button>
          </div>

          {error && <MensajeError>{error}</MensajeError>}

          {/* Región siempre montada para que los lectores de pantalla anuncien cada respuesta. */}
          <div
            aria-live="polite"
            aria-busy={pendiente}
            data-testid="respuesta-asistente"
            className={cn("text-sm break-words whitespace-pre-wrap", (respuesta || pendiente) && "rounded-lg border bg-muted/40 p-3")}
          >
            {pendiente ? "Consultando…" : respuesta}
          </div>

          {!pendiente && <GraficosAsistente graficos={graficos} />}
        </CardContent>
      </Card>
    </section>
  );
}
