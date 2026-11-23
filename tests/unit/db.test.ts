import { describe, expect, it } from "vitest";
import { aplicarMigraciones, MIGRACIONES } from "@/servidor/db/migraciones";
import { crearDbPrueba, crearUsuariosPrueba, productoPrueba } from "../soporte/db";

describe("conexión y migraciones", () => {
  it("activa foreign_keys, WAL y busy_timeout", () => {
    const db = crearDbPrueba();
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(db.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(db.pragma("busy_timeout", { simple: true })).toBe(5000);
  });

  it("no repite migraciones ya aplicadas", () => {
    const db = crearDbPrueba();
    expect(aplicarMigraciones(db)).toBe(0);
    expect(aplicarMigraciones(db)).toBe(0);
    const { n } = db.prepare("SELECT COUNT(*) AS n FROM migraciones").get() as { n: number };
    expect(n).toBe(MIGRACIONES.length);
  });
});

describe("restricciones de la base de datos", () => {
  it("rechaza stock negativo", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    const id = productoPrueba(db, dueno);
    expect(() => db.prepare("UPDATE productos SET stock_milesimas = -1 WHERE id = ?").run(id)).toThrow(/CHECK/);
  });

  it("rechaza un método de pago inválido y una clave de cobro repetida", () => {
    const db = crearDbPrueba();
    const { vendedor } = crearUsuariosPrueba(db);
    const insertar = db.prepare(
      `INSERT INTO ventas (clave_cobro, huella_cobro, usuario_id, metodo_pago, total_centimos, creada_en,
                          cliente_id, cliente_nombre, tipo_comprobante)
       VALUES (?, 'h', ?, ?, 100, '2026-11-23T15:00:00.000Z', 1, 'Cliente varios', 'boleta')`,
    );
    expect(() => insertar.run("clave-1", vendedor.id, "bitcoin")).toThrow(/CHECK/);
    expect(() => insertar.run("clave-1", vendedor.id, "yape")).toThrow(/CHECK/);
    insertar.run("clave-1", vendedor.id, "efectivo");
    expect(() => insertar.run("clave-1", vendedor.id, "billetera")).toThrow(/UNIQUE/);
  });

  it("no permite dos productos activos con el mismo nombre normalizado", () => {
    const db = crearDbPrueba();
    const { dueno } = crearUsuariosPrueba(db);
    productoPrueba(db, dueno, { nombre: "Azúcar Inventada" });
    expect(() =>
      db
        .prepare(
          `INSERT INTO productos (nombre, nombre_busqueda, unidad_medida, precio_centimos, costo_centimos, creado_en, actualizado_en)
           VALUES ('AZUCAR inventada', 'azucar inventada', 'kg', 1, 1, 'x', 'x')`,
        )
        .run(),
    ).toThrow(/UNIQUE/);
  });

  it("valida las claves foráneas", () => {
    const db = crearDbPrueba();
    expect(() =>
      db
        .prepare(
          `INSERT INTO movimientos_stock (producto_id, tipo, delta_milesimas, motivo, usuario_id, creado_en)
           VALUES (999, 'ajuste', 1, 'x', 999, 'x')`,
        )
        .run(),
    ).toThrow(/FOREIGN KEY/);
  });
});
