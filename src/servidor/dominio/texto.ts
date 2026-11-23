/** Normaliza un texto para buscar: minúsculas, sin tildes y con espacios simples. */
export function normalizarBusqueda(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

/** Escapa los comodines de LIKE (% y _) para usarlos con ESCAPE '\'. */
export function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, (c) => `\\${c}`);
}
