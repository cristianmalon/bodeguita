import type { Db } from "./tipos";

/**
 * Migraciones en orden. Cada una se aplica una sola vez y queda registrada en la tabla `migraciones`.
 * Se definen en TypeScript (no en archivos .sql) para que viajen dentro del bundle del servidor.
 */
export type Migracion = { id: string; sql: string; desactivarClavesForaneas?: boolean };

export const MIGRACIONES: ReadonlyArray<Migracion> = [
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
  {
    id: "002_clientes_comprobante_codigo",
    // Reconstruye `ventas` (SQLite no permite cambiar un CHECK): requiere claves foráneas desactivadas.
    desactivarClavesForaneas: true,
    sql: `
      CREATE TABLE clientes (
        id              INTEGER PRIMARY KEY,
        nombre          TEXT NOT NULL CHECK (length(trim(nombre)) > 0),
        nombre_busqueda TEXT NOT NULL,
        documento       TEXT UNIQUE
                        CHECK (documento IS NULL OR (length(documento) IN (8, 11) AND documento NOT GLOB '*[^0-9]*')),
        clave_alta      TEXT UNIQUE,
        es_generico     INTEGER NOT NULL DEFAULT 0 CHECK (es_generico IN (0, 1)),
        creado_por      INTEGER REFERENCES usuarios(id),
        creado_en       TEXT NOT NULL,
        CHECK (es_generico = 0 OR documento IS NULL)
      );
      CREATE UNIQUE INDEX clientes_un_generico ON clientes(es_generico) WHERE es_generico = 1;
      INSERT INTO clientes (id, nombre, nombre_busqueda, es_generico, creado_en)
      VALUES (1, 'Cliente varios', 'cliente varios', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

      ALTER TABLE productos ADD COLUMN codigo_barras TEXT
        CHECK (codigo_barras IS NULL OR (length(codigo_barras) BETWEEN 8 AND 14 AND codigo_barras NOT GLOB '*[^0-9]*'));
      CREATE UNIQUE INDEX productos_codigo_barras ON productos(codigo_barras) WHERE codigo_barras IS NOT NULL;

      CREATE TABLE ventas_nueva (
        id                INTEGER PRIMARY KEY,
        clave_cobro       TEXT NOT NULL UNIQUE,
        huella_cobro      TEXT NOT NULL,
        usuario_id        INTEGER NOT NULL REFERENCES usuarios(id),
        metodo_pago       TEXT NOT NULL CHECK (metodo_pago IN ('efectivo', 'billetera', 'tarjeta')),
        total_centimos    INTEGER NOT NULL CHECK (total_centimos >= 0),
        creada_en         TEXT NOT NULL,
        cliente_id        INTEGER NOT NULL REFERENCES clientes(id),
        cliente_nombre    TEXT NOT NULL,
        cliente_documento TEXT,
        tipo_comprobante  TEXT NOT NULL CHECK (tipo_comprobante IN ('boleta', 'factura')),
        CHECK (tipo_comprobante <> 'factura' OR (cliente_documento IS NOT NULL AND length(cliente_documento) = 11))
      );
      INSERT INTO ventas_nueva (id, clave_cobro, huella_cobro, usuario_id, metodo_pago, total_centimos, creada_en,
                                cliente_id, cliente_nombre, cliente_documento, tipo_comprobante)
      SELECT id, clave_cobro, huella_cobro, usuario_id,
             CASE WHEN metodo_pago IN ('yape', 'plin') THEN 'billetera' ELSE metodo_pago END,
             total_centimos, creada_en, 1, 'Cliente varios', NULL, 'boleta'
        FROM ventas;
      DROP TABLE ventas;
      ALTER TABLE ventas_nueva RENAME TO ventas;
      CREATE INDEX ventas_creada_en ON ventas(creada_en);
    `,
  },
  {
    id: "003_asistente_uso",
    // Solo el conteo diario de preguntas al asistente: nunca el texto ni el tipo de pregunta.
    sql: `
      CREATE TABLE asistente_uso (
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
        fecha_lima TEXT NOT NULL,
        preguntas  INTEGER NOT NULL CHECK (preguntas >= 0),
        PRIMARY KEY (usuario_id, fecha_lima)
      );
    `,
  },
];

type OpcionesMigrar = { hasta?: string };

/**
 * Aplica las migraciones pendientes (o hasta `hasta`, incluida). Devuelve cuántas se aplicaron.
 * Una migración con `desactivarClavesForaneas` desactiva PRAGMA foreign_keys FUERA de la transacción
 * (dentro no tiene efecto), verifica `foreign_key_check` antes de confirmar y siempre lo reactiva.
 */
export function aplicarMigraciones(db: Db, opciones: OpcionesMigrar = {}): number {
  db.exec("CREATE TABLE IF NOT EXISTS migraciones (id TEXT PRIMARY KEY, aplicada_en TEXT NOT NULL)");
  const aplicadas = new Set(
    (db.prepare("SELECT id FROM migraciones").all() as { id: string }[]).map((fila) => fila.id),
  );
  let cantidad = 0;
  for (const migracion of MIGRACIONES) {
    if (!aplicadas.has(migracion.id)) {
      const sinFk = migracion.desactivarClavesForaneas === true;
      if (sinFk) db.pragma("foreign_keys = OFF");
      try {
        db.transaction(() => {
          db.exec(migracion.sql);
          if (sinFk) {
            const invalidas = db.pragma("foreign_key_check") as unknown[];
            if (invalidas.length > 0) {
              throw new Error(`La migración ${migracion.id} deja ${invalidas.length} referencias inválidas`);
            }
          }
          db.prepare("INSERT INTO migraciones (id, aplicada_en) VALUES (?, ?)").run(migracion.id, new Date().toISOString());
        }).immediate();
      } finally {
        if (sinFk) db.pragma("foreign_keys = ON");
      }
      cantidad++;
    }
    if (opciones.hasta === migracion.id) break;
  }
  return cantidad;
}
