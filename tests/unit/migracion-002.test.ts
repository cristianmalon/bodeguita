/**
 * Tareas 1.1 y 1.2 / spec resumen-diario "Ventas anteriores con Yape y Plin" y design D1.
 * Se construye una base solo con la migración 001 y datos inventados, y luego se migra.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { aplicarMigraciones } from "@/servidor/db/migraciones";

const abiertas: { db: Database.Database; dir: string }[] = [];
afterEach(() => {
  for (const { db, dir } of abiertas.splice(0)) {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function baseVersion001() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bodeguita-migracion-"));
  const db = new Database(path.join(dir, "m.db"));
  abiertas.push({ db, dir });
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  aplicarMigraciones(db, { hasta: "001_inicial" });
  const t = "2026-11-23T15:00:00.000Z";
  db.exec(`
    INSERT INTO usuarios (id, nombre, correo, hash_contrasena, rol, creado_en)
      VALUES (1, 'Vendedor Prueba', 'v@prueba.test', 'x', 'vendedor', '${t}');
    INSERT INTO productos (id, nombre, nombre_busqueda, unidad_medida, precio_centimos, costo_centimos, stock_milesimas, creado_en, actualizado_en)
      VALUES (1, 'Gaseosa Inventada', 'gaseosa inventada', 'unidad', 250, 180, 7000, '${t}', '${t}');
    INSERT INTO ventas (id, clave_cobro, huella_cobro, usuario_id, metodo_pago, total_centimos, creada_en) VALUES
      (1, 'clave-yape-00000001', 'h1', 1, 'yape', 300, '${t}'),
      (2, 'clave-plin-00000002', 'h2', 1, 'plin', 200, '${t}'),
      (3, 'clave-efec-00000003', 'h3', 1, 'efectivo', 250, '${t}');
    INSERT INTO venta_items (venta_id, producto_id, nombre_producto, unidad_medida, precio_unitario_centimos, costo_unitario_centimos, cantidad_milesimas, subtotal_centimos) VALUES
      (1, 1, 'Gaseosa Inventada', 'unidad', 300, 180, 1000, 300),
      (2, 1, 'Gaseosa Inventada', 'unidad', 200, 180, 1000, 200),
      (3, 1, 'Gaseosa Inventada', 'unidad', 250, 180, 1000, 250);
    INSERT INTO movimientos_stock (producto_id, tipo, delta_milesimas, motivo, venta_id, usuario_id, creado_en) VALUES
      (1, 'inicial', 10000, 'Stock inicial', NULL, 1, '${t}'),
      (1, 'venta', -1000, NULL, 1, 1, '${t}'),
      (1, 'venta', -1000, NULL, 2, 1, '${t}'),
      (1, 'venta', -1000, NULL, 3, 1, '${t}');
  `);
  return db;
}

describe("migración 002_clientes_comprobante_codigo", () => {
  it("convierte Yape y Plin en billetera sin perder ventas, líneas ni movimientos", () => {
    const db = baseVersion001();
    expect(aplicarMigraciones(db, { hasta: "002_clientes_comprobante_codigo" })).toBe(1);

    const ventas = db.prepare("SELECT id, metodo_pago, cliente_id, cliente_nombre, cliente_documento, tipo_comprobante FROM ventas ORDER BY id").all();
    expect(ventas).toEqual([
      { id: 1, metodo_pago: "billetera", cliente_id: 1, cliente_nombre: "Cliente varios", cliente_documento: null, tipo_comprobante: "boleta" },
      { id: 2, metodo_pago: "billetera", cliente_id: 1, cliente_nombre: "Cliente varios", cliente_documento: null, tipo_comprobante: "boleta" },
      { id: 3, metodo_pago: "efectivo", cliente_id: 1, cliente_nombre: "Cliente varios", cliente_documento: null, tipo_comprobante: "boleta" },
    ]);
    expect((db.prepare("SELECT COUNT(*) n FROM venta_items").get() as { n: number }).n).toBe(3);
    expect((db.prepare("SELECT COUNT(*) n FROM movimientos_stock WHERE venta_id IS NOT NULL").get() as { n: number }).n).toBe(3);
    expect(db.pragma("foreign_key_check")).toEqual([]);
  });

  it("deja las claves foráneas activas y siguen protegiendo ventas", () => {
    const db = baseVersion001();
    aplicarMigraciones(db);
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(() =>
      db.prepare(
        `INSERT INTO venta_items (venta_id, producto_id, nombre_producto, unidad_medida, precio_unitario_centimos, costo_unitario_centimos, cantidad_milesimas, subtotal_centimos)
         VALUES (999, 1, 'x', 'unidad', 1, 1, 1000, 1)`,
      ).run(),
    ).toThrow(/FOREIGN KEY/);
  });

  it("crea 'Cliente varios' y las nuevas restricciones de la base", () => {
    const db = baseVersion001();
    aplicarMigraciones(db);
    expect(db.prepare("SELECT id, nombre, documento, es_generico FROM clientes").all()).toEqual([
      { id: 1, nombre: "Cliente varios", documento: null, es_generico: 1 },
    ]);
    const venta = db.prepare(
      `INSERT INTO ventas (clave_cobro, huella_cobro, usuario_id, metodo_pago, total_centimos, creada_en, cliente_id, cliente_nombre, cliente_documento, tipo_comprobante)
       VALUES (?, 'h', 1, ?, 100, 'x', 1, 'Cliente varios', ?, ?)`,
    );
    expect(() => venta.run("clave-nueva-0000001", "yape", null, "boleta")).toThrow(/CHECK/);
    expect(() => venta.run("clave-nueva-0000002", "efectivo", null, "factura")).toThrow(/CHECK/);
    expect(() => venta.run("clave-nueva-0000003", "efectivo", "00000001", "factura")).toThrow(/CHECK/);
    expect(() => db.prepare("UPDATE productos SET codigo_barras = '1234567' WHERE id = 1").run()).toThrow(/CHECK/);
    expect(() => db.prepare("UPDATE productos SET codigo_barras = '20000A0000046' WHERE id = 1").run()).toThrow(/CHECK/);
    expect(() =>
      db.prepare("INSERT INTO clientes (nombre, nombre_busqueda, es_generico, creado_en) VALUES ('Otro genérico', 'otro', 1, 'x')").run(),
    ).toThrow(/UNIQUE/);
  });

  it("hace rollback y reactiva las claves foráneas si quedan referencias inválidas", () => {
    const db = baseVersion001();
    // Referencia rota creada a propósito con las claves foráneas desactivadas.
    db.pragma("foreign_keys = OFF");
    db.prepare(
      `INSERT INTO venta_items (venta_id, producto_id, nombre_producto, unidad_medida, precio_unitario_centimos, costo_unitario_centimos, cantidad_milesimas, subtotal_centimos)
       VALUES (777, 1, 'x', 'unidad', 1, 1, 1000, 1)`,
    ).run();
    db.pragma("foreign_keys = ON");

    expect(() => aplicarMigraciones(db)).toThrow(/referencias inválidas/);
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(db.prepare("SELECT id FROM migraciones").all()).toEqual([{ id: "001_inicial" }]);
    expect(db.prepare("SELECT metodo_pago FROM ventas WHERE id = 1").get()).toEqual({ metodo_pago: "yape" });
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'clientes'").get()).toBeUndefined();
  });
});
