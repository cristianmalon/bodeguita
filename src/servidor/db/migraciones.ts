import type { Db } from "./tipos";

/**
 * Migraciones en orden. Cada una se aplica una sola vez y queda registrada en la tabla `migraciones`.
 * Se definen en TypeScript (no en archivos .sql) para que viajen dentro del bundle del servidor.
 */
export const MIGRACIONES: ReadonlyArray<{ id: string; sql: string }> = [
  {
    id: "001_inicial",
    sql: `
      CREATE TABLE usuarios (
        id              INTEGER PRIMARY KEY,
        nombre          TEXT NOT NULL,
        correo          TEXT NOT NULL UNIQUE COLLATE NOCASE,
        hash_contrasena TEXT NOT NULL,
        rol             TEXT NOT NULL CHECK (rol IN ('dueno', 'vendedor')),
        creado_en       TEXT NOT NULL
      );

      CREATE TABLE sesiones (
        id         INTEGER PRIMARY KEY,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expira_en  TEXT NOT NULL,
        creado_en  TEXT NOT NULL
      );

      CREATE TABLE productos (
        id                     INTEGER PRIMARY KEY,
        nombre                 TEXT NOT NULL CHECK (length(trim(nombre)) > 0),
        nombre_busqueda        TEXT NOT NULL,
        unidad_medida          TEXT NOT NULL CHECK (unidad_medida IN ('unidad', 'kg')),
        precio_centimos        INTEGER NOT NULL CHECK (precio_centimos >= 0),
        costo_centimos         INTEGER NOT NULL CHECK (costo_centimos >= 0),
        stock_milesimas        INTEGER NOT NULL DEFAULT 0 CHECK (stock_milesimas >= 0),
        stock_minimo_milesimas INTEGER NOT NULL DEFAULT 0 CHECK (stock_minimo_milesimas >= 0),
        activo                 INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
        creado_en              TEXT NOT NULL,
        actualizado_en         TEXT NOT NULL
      );
      CREATE UNIQUE INDEX productos_nombre_activo ON productos(nombre_busqueda) WHERE activo = 1;

      CREATE TABLE ventas (
        id             INTEGER PRIMARY KEY,
        clave_cobro    TEXT NOT NULL UNIQUE,
        huella_cobro   TEXT NOT NULL,
        usuario_id     INTEGER NOT NULL REFERENCES usuarios(id),
        metodo_pago    TEXT NOT NULL CHECK (metodo_pago IN ('efectivo', 'yape', 'plin', 'tarjeta')),
        total_centimos INTEGER NOT NULL CHECK (total_centimos >= 0),
        creada_en      TEXT NOT NULL
      );
      CREATE INDEX ventas_creada_en ON ventas(creada_en);

      CREATE TABLE venta_items (
        id                       INTEGER PRIMARY KEY,
        venta_id                 INTEGER NOT NULL REFERENCES ventas(id),
        producto_id              INTEGER NOT NULL REFERENCES productos(id),
        nombre_producto          TEXT NOT NULL,
        unidad_medida            TEXT NOT NULL CHECK (unidad_medida IN ('unidad', 'kg')),
        precio_unitario_centimos INTEGER NOT NULL CHECK (precio_unitario_centimos >= 0),
        costo_unitario_centimos  INTEGER NOT NULL CHECK (costo_unitario_centimos >= 0),
        cantidad_milesimas       INTEGER NOT NULL CHECK (cantidad_milesimas > 0),
        subtotal_centimos        INTEGER NOT NULL CHECK (subtotal_centimos >= 0)
      );
      CREATE INDEX venta_items_venta ON venta_items(venta_id);
      CREATE INDEX venta_items_producto ON venta_items(producto_id);

      CREATE TABLE movimientos_stock (
        id              INTEGER PRIMARY KEY,
        producto_id     INTEGER NOT NULL REFERENCES productos(id),
        tipo            TEXT NOT NULL CHECK (tipo IN ('inicial', 'venta', 'ajuste')),
        delta_milesimas INTEGER NOT NULL,
        motivo          TEXT,
        venta_id        INTEGER REFERENCES ventas(id),
        usuario_id      INTEGER NOT NULL REFERENCES usuarios(id),
        creado_en       TEXT NOT NULL,
        CHECK (tipo = 'inicial' OR delta_milesimas <> 0),
        CHECK (tipo <> 'ajuste' OR (motivo IS NOT NULL AND length(trim(motivo)) > 0)),
        CHECK (tipo <> 'venta' OR venta_id IS NOT NULL)
      );
      CREATE INDEX movimientos_producto ON movimientos_stock(producto_id, creado_en);
    `,
  },
];

/** Aplica las migraciones pendientes. Devuelve cuántas se aplicaron. */
export function aplicarMigraciones(db: Db): number {
  db.exec("CREATE TABLE IF NOT EXISTS migraciones (id TEXT PRIMARY KEY, aplicada_en TEXT NOT NULL)");
  const aplicadas = new Set(
    (db.prepare("SELECT id FROM migraciones").all() as { id: string }[]).map((fila) => fila.id),
  );
  let cantidad = 0;
  for (const migracion of MIGRACIONES) {
    if (aplicadas.has(migracion.id)) continue;
    db.transaction(() => {
      db.exec(migracion.sql);
      db.prepare("INSERT INTO migraciones (id, aplicada_en) VALUES (?, ?)").run(migracion.id, new Date().toISOString());
    }).immediate();
    cantidad++;
  }
  return cantidad;
}
