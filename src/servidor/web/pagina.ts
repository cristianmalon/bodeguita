import "server-only";
import { unstable_rethrow } from "next/navigation";
import { registrarErrorInesperado } from "./registro";

/**
 * Envuelve las cargas de datos de una página de servidor (design D7). Un error de Postgres trae
 * en `message` y `detail` valores como documentos o nombres; si llegara sin atrapar a Next.js,
 * quedaría en sus registros. Aquí se registra solo el tipo y el código, y se relanza un error sin datos.
 * `redirect()` y `notFound()` pasan tal cual.
 */
export async function cargarPagina<T>(nombre: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    unstable_rethrow(error);
    registrarErrorInesperado(nombre, error);
    throw new Error("Error al cargar la página");
  }
}
