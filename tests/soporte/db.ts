import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach } from "vitest";
import { abrirDb, type Db } from "@/servidor/db/conexion";
import { crearUsuario, type Usuario } from "@/servidor/auth/usuarios";
import { crearProducto, type DatosProducto } from "@/servidor/servicios/productos";

const abiertas: { db: Db; dir: string }[] = [];

afterEach(() => {
  for (const { db, dir } of abiertas.splice(0)) {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** Base SQLite nueva en un archivo temporal, con migraciones aplicadas. */
export function crearDbPrueba(): Db {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bodeguita-prueba-"));
  const db = abrirDb(path.join(dir, "prueba.db"));
  abiertas.push({ db, dir });
  return db;
}

/** Usuarios inventados para pruebas (no son credenciales reales). */
export function crearUsuariosPrueba(db: Db): { dueno: Usuario; vendedor: Usuario } {
  const idDueno = crearUsuario(db, {
    nombre: "Dueña Prueba",
    correo: "duena@prueba.test",
    contrasena: "contrasena-prueba-1",
    rol: "dueno",
  });
  const idVendedor = crearUsuario(db, {
    nombre: "Vendedor Prueba",
    correo: "vendedor@prueba.test",
    contrasena: "contrasena-prueba-2",
    rol: "vendedor",
  });
  return {
    dueno: { id: idDueno, nombre: "Dueña Prueba", correo: "duena@prueba.test", rol: "dueno" },
    vendedor: { id: idVendedor, nombre: "Vendedor Prueba", correo: "vendedor@prueba.test", rol: "vendedor" },
  };
}

export function productoPrueba(db: Db, dueno: Usuario, datos: Partial<DatosProducto> = {}): number {
  return crearProducto(db, dueno, {
    nombre: "Gaseosa Inventada 500 ml",
    unidad: "unidad",
    precio: "2,50",
    costo: "1,80",
    stockMinimo: "5",
    stockInicial: "10",
    ...datos,
  });
}

export function stockDe(db: Db, id: number): number {
  return (db.prepare("SELECT stock_milesimas AS s FROM productos WHERE id = ?").get(id) as { s: number }).s;
}
