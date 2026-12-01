/**
 * Conversión de los tipos de Postgres que el código no recibe tal cual (design D1).
 * Funciones puras: las usan el adaptador `pg` y el de pglite, y se prueban sin base.
 */

/** OIDs de Postgres que se convierten. */
export const OID = { INT8: 20, TIMESTAMP: 1114, TIMESTAMPTZ: 1184, DATE: 1082 } as const;

/** `int8` (lo que devuelven COUNT y SUM de enteros) a `number`. Lanza si no es un entero seguro. */
export function parsearInt8(texto: string): number {
  const numero = Number(texto);
  if (!Number.isSafeInteger(numero) || !/^-?\d+$/.test(texto)) {
    throw new RangeError("La base devolvió un entero fuera del rango seguro");
  }
  return numero;
}

const MARCA_TIEMPO =
  /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(?:(Z)|([+-])(\d{2})(?::?(\d{2}))?(?::?(\d{2}))?)?$/;

/**
 * `timestamptz` en su formato de texto ("2026-11-24 02:30:00.123+00", con cualquier desfase)
 * a texto ISO UTC con milisegundos ("2026-11-24T02:30:00.123Z"). Sin zona se toma como UTC.
 * Lanza ante "infinity" o fechas antes de Cristo, que la app nunca guarda.
 */
export function parsearMarcaTiempo(texto: string): string {
  const partes = MARCA_TIEMPO.exec(texto);
  if (!partes) throw new RangeError("La base devolvió una fecha con un formato inesperado");
  const [, anio, mes, dia, hora, minuto, segundo, fraccion, , signo, dh, dm, ds] = partes;
  const milisegundos = Number((fraccion ?? "0").padEnd(3, "0").slice(0, 3));
  const desfaseSegundos =
    signo === undefined ? 0 : (signo === "-" ? -1 : 1) * (Number(dh) * 3600 + Number(dm ?? 0) * 60 + Number(ds ?? 0));
  const utc =
    Date.UTC(Number(anio), Number(mes) - 1, Number(dia), Number(hora), Number(minuto), Number(segundo), milisegundos) -
    desfaseSegundos * 1000;
  return new Date(utc).toISOString();
}

/** `date` queda como texto "AAAA-MM-DD" (sin convertir a Date, que movería el día según la zona). */
export function parsearFecha(texto: string): string {
  return texto;
}

/** Conversor para un OID, o undefined si se usa el del driver. */
export function conversorPara(oid: number): ((texto: string) => unknown) | undefined {
  switch (oid) {
    case OID.INT8:
      return parsearInt8;
    case OID.TIMESTAMP:
    case OID.TIMESTAMPTZ:
      return parsearMarcaTiempo;
    case OID.DATE:
      return parsearFecha;
    default:
      return undefined;
  }
}
