import "server-only";
import type { Db } from "../db/tipos";
import { esViolacionUnica } from "../db/errores";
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

type FilaCliente = { id: number; nombre: string; documento: string | null; es_generico: boolean };

const LARGO_MAXIMO_NOMBRE = 100;
const NOMBRE_RESERVADO = "cliente varios";
const LIMITE_RESULTADOS = 10;

function aClienteCaja(fila: FilaCliente, usuario: Usuario): ClienteCaja {
  return {
    id: fila.id,
    nombre: fila.nombre,
    documentoVisible: fila.documento ? etiquetaDocumento(fila.documento, usuario.rol !== "dueno") : null,
    tieneRuc: esRuc(fila.documento),
    esGenerico: fila.es_generico,
  };
}

export type DatosCliente = { nombre: unknown; documento?: unknown; claveAlta?: unknown };

/**
 * Crea un cliente (vendedor o dueño). Con la misma `claveAlta` (un mismo envío del formulario)
 * devuelve el cliente ya creado en lugar de crear otro.
 */
export async function crearCliente(
  db: Db,
  usuario: Usuario,
  datos: DatosCliente,
  ahora: Date = new Date(),
): Promise<ClienteCaja> {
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

  const alta = (tx: Db) => insertarCliente(tx, usuario, { nombre, nombreBusqueda, documento, claveAlta }, ahora);
  try {
    return await db.transaccion(alta);
  } catch (error) {
    if (esViolacionUnica(error, "clientes_documento_key")) {
      throw new ErrorNegocio("Ya existe un cliente con ese documento");
    }
    // Respaldo (design D4): si a pesar del candado otra alta con la misma clave ganó, se devuelve esa.
    if (claveAlta !== null && esViolacionUnica(error, "clientes_clave_alta_key")) {
      return db.transaccion(alta);
    }
    throw error;
  }
}

/**
 * Dentro de la transacción: el candado por clave de alta pone en serie dos envíos simultáneos
 * del mismo formulario (design D4). El segundo espera, encuentra el cliente y lo devuelve.
 */
async function insertarCliente(
  tx: Db,
  usuario: Usuario,
  datos: { nombre: string; nombreBusqueda: string; documento: string | null; claveAlta: string | null },
  ahora: Date,
): Promise<ClienteCaja> {
  if (datos.claveAlta !== null) {
    await tx.una("SELECT pg_advisory_xact_lock(hashtextextended('alta:' || $1, 0))", [datos.claveAlta]);
    const existente = await tx.una<FilaCliente>(
      "SELECT id, nombre, documento, es_generico FROM clientes WHERE clave_alta = $1",
      [datos.claveAlta],
    );
    if (existente) return aClienteCaja(existente, usuario);
  }
  const fila = await tx.una<{ id: number }>(
    `INSERT INTO clientes (nombre, nombre_busqueda, documento, clave_alta, es_generico, creado_por, creado_en)
     VALUES ($1, $2, $3, $4, false, $5, $6)
     RETURNING id`,
    [datos.nombre, datos.nombreBusqueda, datos.documento, datos.claveAlta, usuario.id, ahora.toISOString()],
  );
  return aClienteCaja({ id: fila!.id, nombre: datos.nombre, documento: datos.documento, es_generico: false }, usuario);
}

/**
 * Selector de cliente: por parte del nombre (sin tildes ni mayúsculas) o por el documento completo
 * (8 u 11 dígitos exactos). Sin texto, "Cliente varios" va primero.
 */
export async function buscarClientes(db: Db, usuario: Usuario, texto: unknown): Promise<ClienteCaja[]> {
  asegurarRol(usuario, "dueno", "vendedor");
  const crudo = String(texto ?? "").trim().slice(0, 80);
  let filas: FilaCliente[];
  if (crudo === "") {
    filas = await db.consultar<FilaCliente>(
      `SELECT id, nombre, documento, es_generico FROM clientes
        ORDER BY es_generico DESC, nombre_busqueda ASC LIMIT $1`,
      [LIMITE_RESULTADOS],
    );
  } else {
    const porDocumento = /^(\d{8}|\d{11})$/.test(crudo) ? crudo : null;
    const busqueda = normalizarBusqueda(crudo);
    filas = await db.consultar<FilaCliente>(
      `SELECT id, nombre, documento, es_generico FROM clientes
        WHERE nombre_busqueda LIKE $1 ESCAPE '\\' OR ($2::text IS NOT NULL AND documento = $2)
        ORDER BY es_generico DESC, nombre_busqueda ASC LIMIT $3`,
      [`%${escaparLike(busqueda)}%`, porDocumento, LIMITE_RESULTADOS],
    );
  }
  return filas.map((fila) => aClienteCaja(fila, usuario));
}
