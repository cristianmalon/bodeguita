import { ErrorNegocio } from "./errores";

/** Perú no usa horario de verano: Lima es siempre UTC-5. */
const DESFASE_LIMA_MS = 5 * 60 * 60 * 1000;
const UN_DIA_MS = 24 * 60 * 60 * 1000;

/** Día calendario de Lima ("AAAA-MM-DD") para un instante dado. */
export function fechaLima(instante: Date = new Date()): string {
  return new Date(instante.getTime() - DESFASE_LIMA_MS).toISOString().slice(0, 10);
}

/** Límites UTC [inicio, fin) del día calendario de Lima indicado. */
export function rangoUtcDelDiaLima(fecha: string): { inicio: string; fin: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new ErrorNegocio("Fecha no válida");
  const medianocheLimaEnUtc = new Date(`${fecha}T00:00:00.000Z`).getTime() + DESFASE_LIMA_MS;
  if (Number.isNaN(medianocheLimaEnUtc)) throw new ErrorNegocio("Fecha no válida");
  return {
    inicio: new Date(medianocheLimaEnUtc).toISOString(),
    fin: new Date(medianocheLimaEnUtc + UN_DIA_MS).toISOString(),
  };
}

/** Instante UTC que corresponde a una fecha y hora de Lima. */
export function instanteDesdeHoraLima(fecha: string, horas: number, minutos = 0): Date {
  const { inicio } = rangoUtcDelDiaLima(fecha);
  return new Date(new Date(inicio).getTime() + (horas * 60 + minutos) * 60 * 1000);
}

/** Suma días a una fecha "AAAA-MM-DD". */
export function sumarDias(fecha: string, dias: number): string {
  return new Date(new Date(`${fecha}T12:00:00.000Z`).getTime() + dias * UN_DIA_MS).toISOString().slice(0, 10);
}

const formatoFechaHora = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Fecha y hora en hora de Lima: "23/11/2026, 14:05". */
export function formatearFechaHoraLima(isoUtc: string): string {
  return formatoFechaHora.format(new Date(isoUtc));
}

const formatoFechaLarga = new Intl.DateTimeFormat("es-PE", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** "lunes, 23 de noviembre de 2026" para una fecha "AAAA-MM-DD". */
export function formatearFechaLarga(fecha: string): string {
  return formatoFechaLarga.format(new Date(`${fecha}T12:00:00.000Z`));
}
