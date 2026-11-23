import "server-only";
import type { Db } from "../db/tipos";
import { asegurarRol, type Usuario } from "../auth/usuarios";
import { esRuc, etiquetaDocumento, tipoDocumento } from "../dominio/documentos";
import { ErrorNegocio } from "../dominio/errores";
import { escaparLike, normalizarBusqueda } from "../dominio/texto";

/**
 * Cliente tal como lo recibe la caja. El documento completo solo viaja al dueño;
 * al vendedor le llega enmascarado ("DNI ••••0001").
 */
export type ClienteCaja = {
  id: number;
  nombre: string;
  documentoVisible: string | null;
  tieneRuc: boolean;
  esGenerico: boolean;
};

type FilaCliente = { id: number; nombre: string; documento: string | null; es_generico: number };

const LARGO_MAXIMO_NOMBRE = 100;
const NOMBRE_RESERVADO = "cliente varios";
const LIMITE_RESULTADOS = 10;

function aClienteCaja(fila: FilaCliente, usuario: Usuario): ClienteCaja {
  return {
    id: fila.id,
    nombre: fila.nombre,
    documentoVisible: fila.documento ? etiquetaDocumento(fila.documento, usuario.rol !== "dueno") : null,
    tieneRuc: esRuc(fila.documento),
    esGenerico: fila.es_generico === 1,
  };
}

export type DatosCliente = { nombre: unknown; documento?: unknown; claveAlta?: unknown };

/**
 * Crea un cliente (vendedor o dueño). Con la misma `claveAlta` (un mismo envío del formulario)
 * devuelve el cliente ya creado en lugar de crear otro.
 */
export function crearCliente(db: Db, usuario: Usuario, datos: DatosCliente, ahora: Date = new Date()): ClienteCaja {
  asegurarRol(usuario, "dueno", "vendedor");

  const nombre = String(datos.nombre ?? "").trim().replace(/\s+/g, " ");
  if (!nombre) throw new ErrorNegocio("Ingresa el nombre del cliente");
  if (nombre.length > LARGO_MAXIMO_NOMBRE) {
    throw new ErrorNegocio(`El nombre puede tener como máximo ${LARGO_MAXIMO_NOMBRE} caracteres`);
  }
  const nombreBusqueda = normalizarBusqueda(nombre);
  if (nombreBusqueda === NOMBRE_RESERVADO) throw new ErrorNegocio("Ese nombre está reservado");

  const textoDocumento = datos.documento === undefined || datos.documento === null ? "" : String(datos.documento);
  const documento = textoDocumento === "" ? null : textoDocumento;
  if (documento !== null) tipoDocumento(documento);

  const claveAlta = datos.claveAlta === undefined || datos.claveAlta === null || datos.claveAlta === "" ? null : String(datos.claveAlta);
  if (claveAlta !== null && !/^[A-Za-z0-9-]{16,64}$/.test(claveAlta)) {
    throw new ErrorNegocio("Identificador de alta no válido");
  }

  try {
    return db
      .transaction((): ClienteCaja => {
        if (claveAlta !== null) {
          const existente = db
            .prepare("SELECT id, nombre, documento, es_generico FROM clientes WHERE clave_alta = ?")
            .get(claveAlta) as FilaCliente | undefined;
          if (existente) return aClienteCaja(existente, usuario);
        }
        const resultado = db
          .prepare(
            `INSERT INTO clientes (nombre, nombre_busqueda, documento, clave_alta, es_generico, creado_por, creado_en)
             VALUES (?, ?, ?, ?, 0, ?, ?)`,
          )
          .run(nombre, nombreBusqueda, documento, claveAlta, usuario.id, ahora.toISOString());
        return aClienteCaja(
          { id: Number(resultado.lastInsertRowid), nombre, documento, es_generico: 0 },
          usuario,
        );
      })
      .immediate();
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "SQLITE_CONSTRAINT_UNIQUE" && /documento/.test(error.message)) {
      throw new ErrorNegocio("Ya existe un cliente con ese documento");
    }
    throw error;
  }
}

/**
 * Selector de cliente: por parte del nombre (sin tildes ni mayúsculas) o por el documento completo
 * (8 u 11 dígitos exactos). Sin texto, "Cliente varios" va primero.
 */
export function buscarClientes(db: Db, usuario: Usuario, texto: unknown): ClienteCaja[] {
  asegurarRol(usuario, "dueno", "vendedor");
  const crudo = String(texto ?? "").trim().slice(0, 80);
  let filas: FilaCliente[];
  if (crudo === "") {
    filas = db
      .prepare(
        `SELECT id, nombre, documento, es_generico FROM clientes
          ORDER BY es_generico DESC, nombre_busqueda ASC LIMIT ?`,
      )
      .all(LIMITE_RESULTADOS) as FilaCliente[];
  } else {
    const porDocumento = /^(\d{8}|\d{11})$/.test(crudo) ? crudo : null;
    const busqueda = normalizarBusqueda(crudo);
    filas = db
      .prepare(
        `SELECT id, nombre, documento, es_generico FROM clientes
          WHERE nombre_busqueda LIKE ? ESCAPE '\\' OR (? IS NOT NULL AND documento = ?)
          ORDER BY es_generico DESC, nombre_busqueda ASC LIMIT ?`,
      )
      .all(`%${escaparLike(busqueda)}%`, porDocumento, porDocumento, LIMITE_RESULTADOS) as FilaCliente[];
  }
  return filas.map((fila) => aClienteCaja(fila, usuario));
}
