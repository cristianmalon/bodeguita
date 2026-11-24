# Diseño: caja con clientes, comprobante y escaneo

## Contexto

La motivación está en proposal.md (sección "Por qué"). Los requisitos están en las specs `clientes`, `caja-ventas`, `catalogo-productos` y `resumen-diario`.

Estado actual que condiciona el diseño:

- La migración `001_inicial` (`src/servidor/db/migraciones.ts`) define `ventas.metodo_pago` con `CHECK IN ('efectivo','yape','plin','tarjeta')`. `venta_items.venta_id` y `movimientos_stock.venta_id` referencian `ventas(id)`. `aplicarMigraciones` ejecuta cada migración dentro de una transacción.
- El cobro (`src/servidor/servicios/cobro.ts`) usa una transacción `IMMEDIATE`, `clave_cobro UNIQUE` y una huella SHA-256 de usuario, método y líneas.
- La caja (`src/app/(app)/caja/caja.tsx`) es un componente de cliente. Tiene el método de pago y el botón "Cobrar" dentro de la tarjeta del carrito, y una barra fija solo en celular con "Ir al carrito". Las server actions pasan por `ejecutarAccion`, que hoy registra con `console.error` el error completo cuando es inesperado.
- La interfaz usa shadcn/ui sobre Base UI. Los nombres accesibles y los `data-testid` de la caja los usan las E2E.

## Objetivos / No objetivos

**Objetivos**

- Mantener las garantías del cobro: una sola transacción, nada de stock negativo, idempotencia y precios leídos del servidor. Ahora el cliente y el comprobante también forman parte del contenido protegido.
- Que un lector de código de barras que escribe como teclado (dígitos + Enter) funcione sin pasos extra.
- Que la migración conserve todas las ventas y movimientos existentes.

**No objetivos**

- Una interfaz de administración de clientes: no hay listado, edición ni baja.
- Validar el dígito verificador de DNI, RUC o EAN.
- Que el comprobante tenga validez tributaria. Es una etiqueta interna de la venta.

## Decisiones

### D1. Migración `002_clientes_comprobante_codigo`

**Tabla `clientes`:**

```
clientes (id, nombre, nombre_busqueda, documento NULL UNIQUE, clave_alta NULL UNIQUE,
          es_generico CHECK IN (0,1), creado_por NULL REFERENCES usuarios(id), creado_en)
  CHECK (documento IS NULL OR (length(documento) IN (8, 11) AND documento NOT GLOB '*[^0-9]*'))
  CHECK (es_generico = 0 OR documento IS NULL)
```

- Se inserta `(id = 1, 'Cliente varios', es_generico = 1)`.
- Un índice único parcial sobre `es_generico WHERE es_generico = 1` garantiza que haya un solo cliente genérico.

**Productos:** `ALTER TABLE productos ADD COLUMN codigo_barras TEXT` con un `CHECK` de 8 a 14 dígitos, más `CREATE UNIQUE INDEX productos_codigo ON productos(codigo_barras) WHERE codigo_barras IS NOT NULL`. El índice es único entre todos los productos, activos e inactivos.

**`ventas` se reconstruye**, porque SQLite no permite cambiar un `CHECK`. Se siguen los pasos recomendados por SQLite:
1. `PRAGMA foreign_keys = OFF`, **fuera** de la transacción, porque dentro de ella no tiene efecto.
2. `BEGIN`.
3. Crear `ventas_nueva` con:
   - `metodo_pago CHECK IN ('efectivo', 'billetera', 'tarjeta')`;
   - `cliente_id NOT NULL REFERENCES clientes(id)`, `cliente_nombre NOT NULL` y `cliente_documento NULL`;
   - `tipo_comprobante CHECK IN ('boleta', 'factura')`;
   - `CHECK (tipo_comprobante <> 'factura' OR length(cliente_documento) = 11)`.
4. `INSERT … SELECT` convirtiendo `yape` y `plin` en `billetera`, con `cliente_id = 1`, `cliente_nombre = 'Cliente varios'` y `tipo_comprobante = 'boleta'`.
5. `DROP TABLE ventas` y `ALTER TABLE ventas_nueva RENAME TO ventas`, y volver a crear `ventas_creada_en`.
6. `PRAGMA foreign_key_check`: si devuelve filas, se lanza un error y se hace rollback.
7. `COMMIT` y `PRAGMA foreign_keys = ON`.

Para esto, `aplicarMigraciones` acepta en cada migración la marca `{ desactivarClavesForaneas: true }`, que aplica los pasos 1, 6 y 7 alrededor de su transacción. La conversión de `huella_cobro` no hace falta: las huellas antiguas solo protegen reintentos de carritos ya cobrados.

**Alternativas descartadas:**
- Agregar `billetera` sin reconstruir la tabla: no se puede cambiar el `CHECK` sin recrearla.
- Seguir guardando `yape` o `plin` y agruparlos al mostrar: contradice "se guarda como billetera digital" y deja dos valores para un mismo método.

### D2. Métodos de pago y comprobante en el dominio

- `dominio/pagos.ts`: `METODOS_PAGO = ["efectivo", "billetera", "tarjeta"]`, con los nombres "Efectivo", "Yape / Plin" y "Tarjeta". Los valores `yape` y `plin` dejan de aceptarse en el servidor.
- `dominio/comprobantes.ts`: `TIPOS_COMPROBANTE = ["boleta", "factura"]` y los nombres "Boleta" y "Factura".
- `dominio/documentos.ts`: `tipoDocumento(doc)` devuelve `"dni"` (8 dígitos), `"ruc"` (11) o lanza un error de formato. Lo usan el servicio de clientes y el cobro.

### D3. Cobro con cliente y comprobante

`SolicitudCobro` suma `clienteId` y `comprobante`. Dentro de la misma transacción `IMMEDIATE`:

1. Se valida el método (sin valor por defecto en el servidor: si falta, devuelve "Elige un método de pago") y el comprobante.
2. Se lee el cliente de la base de datos. Si no existe, se rechaza.
3. Si es factura y el documento del cliente no tiene 11 dígitos, se rechaza con "La factura requiere un cliente con RUC".
4. La huella pasa a ser `sha256({ u, m, c: clienteId, t: tipo, l })`. Las líneas se agrupan como hoy.
5. Se inserta la venta con las copias `cliente_nombre`, `cliente_documento` y `tipo_comprobante`.

El cliente envía solo la clave, el método, `clienteId`, el comprobante y las líneas. El nombre y el documento se copian desde la base, nunca desde la petición.

### D4. Servicio y acciones de clientes

- `servicios/clientes.ts`:
  - `crearCliente(db, usuario, { nombre, documento, claveAlta })`: exige el rol de dueño o vendedor. Valida el documento sobre el texto recibido, sin recortar espacios ni quitar guiones, con `^(\d{8}|\d{11})$`. Rechaza "cliente varios" (normalizado) y traduce `SQLITE_CONSTRAINT_UNIQUE` del documento al mensaje "Ya existe un cliente con ese documento".
    - **Doble clic:** el formulario genera un UUID (`claveAlta`) al abrirse. Si ya existe un cliente con esa clave, se devuelve ese cliente en lugar de crear otro, dentro de una transacción `IMMEDIATE`.
  - `buscarClientes(db, usuario, texto)`: busca por `nombre_busqueda LIKE` con `escaparLike`, o por documento **exacto** si el texto tiene 8 u 11 dígitos. Siempre incluye "Cliente varios" primero cuando la búsqueda está vacía y devuelve como máximo 10 resultados.
    - **Documento enmascarado:** si la sesión es de vendedor, el servidor reemplaza el documento por su versión enmascarada antes de responder (`enmascararDocumento`: "DNI ••••0001" o "RUC ••••0001", con solo los 4 últimos dígitos). El documento completo nunca llega a su navegador. `crearCliente` responde igual.
- `caja/acciones.ts` suma `buscarClientesAccion` y `crearClienteAccion`. Las dos pasan por `ejecutarAccion(["dueno", "vendedor"], …)`.

### D5. Código de barras

- `servicios/productos.ts`:
  - `crearProducto` y `editarProducto` aceptan `codigoBarras`. Un texto vacío equivale a `NULL`, se valida con `^\d{8,14}$`, y `SQLITE_CONSTRAINT_UNIQUE` sobre el índice de código se traduce a "Ese código de barras ya pertenece a otro producto".
  - `buscarPorCodigoParaCaja(db, usuario, codigo)` devuelve un resultado discriminado:
    - `{ estado: "encontrado", producto: ProductoCaja }`;
    - `{ estado: "inactivo" }`;
    - `{ estado: "no_registrado", puedeRegistrar: usuario.rol === "dueno" }`.
  
  El permiso para mostrar el botón lo decide el servidor con la sesión, no el cliente.
- `ProductoCaja` **no** incluye el código: no hace falta en el navegador.
- Formulario de producto: un campo "Código de barras", opcional y con `inputMode="numeric"`. `/productos/nuevo?codigo=…` lo precarga solo si el valor cumple `^\d{8,14}$`, y la página solo existe para el dueño.

### D6. Caja: buscador, escaneo y foco

- Una `ref` al `Input` de búsqueda. Después de agregar desde "Agregar", un frecuente o un escaneo, el foco vuelve al buscador con `ref.current.focus()`.
- `onKeyDown` en el buscador: con Enter y un texto que cumple `^\d{8,14}$`, se llama a `buscarPorCodigoAccion`, se limpia el texto y se cancela la búsqueda por nombre pendiente. Con otro texto, Enter no hace nada.
- **Producto por kg:** aparece un panel en línea, "Kilos de X", con un `Input` que recibe el foco, y los botones "Agregar" y "Cancelar".
  - Al confirmar, los kilos se validan con `parsearCantidad` (más que 0 y hasta 3 decimales). Si no son válidos, el panel sigue abierto con el error.
  - Si el producto ya está en el carrito, los kilos se **suman** a su línea; si no, se crea la línea. Luego el foco vuelve al buscador. "Cancelar" cierra sin agregar.
  - Con el panel abierto, un Enter cuyo texto en el campo de kilos cumple `^\d{8,14}$` se trata como un escaneo: se cancela el panel y se procesa ese código.
- **Código no registrado:** se muestra con `MensajeError`. Si `puedeRegistrar` es verdadero, se agrega un enlace con estilo de botón, "Registrar producto con este código", hacia `/productos/nuevo?codigo=…`.
- **Frecuentes:** se renderizan solo si `busqueda.trim() === ""` y en `grid-cols-3` en todos los anchos. En celular, el texto se ajusta en dos líneas (`line-clamp-2`).

### D7. Barra inferior y hoja de cobro

- **Barra:** fija abajo en todos los anchos y visible siempre, también con el carrito vacío ("S/ 0,00"). Lleva `data-testid="total"`, que es el único `total` de la página, y el botón "Cobrar", deshabilitado si no hay líneas. La tarjeta del carrito conserva las líneas y los subtotales, pero ya no el total, el método ni "Cobrar". El contenido de la caja suma un margen inferior para no quedar tapado por la barra.
- **Hoja:** `Sheet` de shadcn/ui, que se instala con `npx shadcn@4.23.0 add sheet` y usa el diálogo de Base UI. Atrapa el foco y se cierra con Esc. Sale desde abajo en celular y desde la derecha desde `lg`. Contiene, en orden:
  1. **Cliente:** un `Input` "Buscar cliente" y los resultados como grupo de radios con nombre y documento. Debajo, "Agregar cliente" despliega un formulario (Nombre, Documento opcional, Guardar). Al guardar, el cliente nuevo queda seleccionado.
  2. **Comprobante:** grupo de radios "Boleta" (por defecto) y "Factura". Si se elige Factura con un cliente sin RUC, se avisa en línea, pero la decisión final la toma el servidor.
  3. **Método de pago:** grupo de radios en una fila (`grid-cols-3`), con "Efectivo" marcado por defecto. Conserva el estilo actual: radio nativo, relleno `bg-primary` y ✓.
  4. **Total** (`data-testid="total-cobro"`), los errores con `MensajeError` y el botón "Confirmar cobro", deshabilitado mientras se procesa.
- **Escaneo con la hoja abierta:** como la hoja atrapa el foco, el buscador no recibe teclas. Ningún campo de la hoja procesa códigos de barras, así que el escaneo se ignora y el carrito no cambia.
- Lo elegido en la hoja vive en el estado del componente de la caja, así que cerrar y abrir la hoja lo conserva. Tras una venta exitosa se reinician el cliente ("Cliente varios"), el comprobante (Boleta), el método (Efectivo) y la clave de cobro, y la hoja se cierra.

**Alternativas descartadas:**
- Dejar el método en la tarjeta del carrito: no cumple la barra "solo total + Cobrar".
- Un modal centrado: en celular tapa el teclado del formulario de cliente. Una hoja inferior se adapta mejor.

### D8. Sin datos personales en los logs

`ejecutarAccion` deja de pasar el objeto de error completo a `console.error`. Registra solo el nombre de la acción, `error.name` y `error.code` (si existe), nunca `message` ni los argumentos. Los mensajes de `ErrorNegocio` que se muestran al usuario no incluyen el documento del cliente. Una prueba unitaria captura `console.error` mientras provoca un fallo al crear un cliente y comprueba que no aparecen ni el nombre ni el documento.

### D9. Resumen

`resumenDelDia` usa los tres métodos nuevos. La página muestra `metodo-efectivo`, `metodo-billetera` y `metodo-tarjeta`. Las ventas antiguas ya quedan como `billetera` gracias a la migración (D1).

### D10. Datos de ejemplo

- **Códigos:** se usa el prefijo GS1 `200`, reservado para uso interno de cada tienda, así que no corresponde a productos reales. Hay 13 dígitos, de `2000000000015` en adelante, para unos 18 de los 25 productos; el resto queda sin código para probar la búsqueda por nombre.
- **Clientes inventados**, con números claramente ficticios (ceros iniciales): 3 con DNI (`00000001`…) y 2 con RUC (`20000000001`, `20000000002`).
- **Ventas:** alrededor de un 15 % con Factura a un cliente con RUC y un 20 % con Boleta a un cliente con DNI. El resto, con "Cliente varios". Los métodos se reparten entre Efectivo, billetera y Tarjeta.

### D11. Pruebas

**Unitarias (Vitest):**
- la migración sobre una base con ventas `yape` y `plin`, que queda en `billetera` sin perder líneas ni movimientos y pasa `foreign_key_check`;
- clientes: formato, duplicados, nombre reservado y sin datos personales en los logs;
- cobro: factura con y sin RUC, cliente inexistente, copias del cliente y huella con cliente y tipo;
- código de barras: formato, unicidad entre activos e inactivos, búsqueda exacta y `puedeRegistrar` según el rol;
- resumen con tres métodos.

**E2E que hay que actualizar** (las mismas que lista el proposal):
- `caja.spec.ts`: los 4 flujos de cobro.
- `caja-frecuentes-pago.spec.ts`: el método de pago con 3 opciones y Efectivo por defecto.
- `seguridad.spec.ts`: la prueba de filtración, que cambia de botones.
- `resumen.spec.ts`: `metodo-billetera`.

**E2E nuevas:**
- frecuentes que se ocultan al buscar y vuelven al borrar;
- barra sin "Ir al carrito" y hoja que se abre y se cierra sin cobrar;
- doble clic en "Confirmar cobro";
- factura sin RUC rechazada y factura con un cliente agregado desde la hoja;
- escaneo de un producto por unidad (dos veces), de uno por kg y de un código no registrado, visto por el vendedor y por el dueño (el botón abre el formulario con el código).

### D12. Productos agotados

- **Frecuentes:** `productosFrecuentesParaCaja` agrega `AND p.stock_milesimas > 0`. El orden y el límite de 6 no cambian, así que un producto agotado deja su lugar al siguiente con stock.
- **Datos del stock en la caja:** la caja ya recibe `stockMilesimas` en cada `ProductoCaja` (búsqueda, frecuentes y escaneo), así que el tope se calcula en el cliente con ese valor y no hace falta otra consulta. Es una ayuda de interfaz: el servidor sigue siendo la fuente de verdad (D3 y "Stock insuficiente bloquea la venta").
- **Resultados de búsqueda:** con `stockMilesimas === 0` se muestra un `Badge` "Agotado" con `id`, y el botón "Agregar X" queda `disabled` con `aria-describedby` hacia ese `Badge`. El nombre accesible del botón no cambia.
- **Escaneo:** `buscarPorCodigoParaCaja` no cambia. Si devuelve `encontrado` con stock 0, la caja muestra `MensajeError` "X está agotado", no agrega nada y devuelve el foco al buscador.
- **Tope de cantidad:** una función pura `limitarAlStock(milesimas, stockMilesimas)` se aplica en tres lugares: al escribir la cantidad de una línea (si el texto es válido y supera el stock, se reemplaza por el máximo con `milesimasATexto`), al volver a agregar el producto y al sumar kilos en el panel. Cuando recorta, la línea muestra "Solo quedan N" (con `formatearCantidad`) asociado a su campo con `aria-describedby`. Un texto inválido se sigue dejando para que la cotización muestre su error, como hasta ahora.
- **Stock desactualizado:** el stock que conoce la caja puede ser viejo si otra sesión vende o ajusta. En ese caso el cobro lo rechaza el servidor con "No hay stock suficiente de X: quedan N". Tras un cobro exitoso, `router.refresh()` y la nueva búsqueda actualizan el stock visible.
- **Alternativa descartada:** consultar el stock en el servidor en cada cambio de cantidad. Agrega peticiones y no elimina la carrera con otras sesiones, que solo resuelve la transacción del cobro.

## Riesgos / Compromisos

- **[La reconstrucción de `ventas` falla a mitad de camino]** → Todo ocurre dentro de una transacción, con `foreign_key_check` antes del `COMMIT`, y se cubre con una prueba sobre una base con datos. Antes de migrar una base real, conviene copiar `data/bodeguita.db` (eso va en el README).
- **[`PRAGMA foreign_keys` dentro de una transacción no tiene efecto]** → La marca `desactivarClavesForaneas` lo ejecuta fuera de la transacción. Una prueba verifica que después de migrar siga en `1`.
- **[Lectores que envían Tab en vez de Enter, o un prefijo o sufijo]** → Solo se admite Enter, que es la configuración de fábrica de la mayoría de los lectores USB, y queda documentado. Otros sufijos quedan fuera de alcance.
- **[Stock que ve la caja desactualizado]** (otra sesión vendió o ajustó) → El tope de cantidad podría permitir más que el stock real; el cobro lo rechaza el servidor sin registrar nada y conserva el carrito (D12).
- **[Un escaneo mientras el foco está en otro campo]** (por ejemplo, la cantidad de una línea) → Los dígitos irían a ese campo. Se mitiga devolviendo el foco al buscador después de cada acción de agregar. Editar cantidades a mano sigue siendo posible.
- **[Cambio de huella]** → Un carrito armado antes de actualizar y reenviado después generaría otra huella. Como la app corre en local y se actualiza con la caja cerrada, se acepta.
- **[Las E2E dependen de nombres que cambian]** ("Cobrar" → "Confirmar cobro", "Yape" → "Yape / Plin") → Se actualizan en el mismo grupo de tareas que la interfaz, y `CLAUDE.md` se corrige.
- **[El documento del cliente es un dato personal]** → No se registra en los logs (D8). Al vendedor solo le llega enmascarado (D4) y la búsqueda por documento exige el número completo, así que no puede recorrer documentos por prefijo. Nunca aparece en las respuestas del resumen.

## Plan de migración

1. Detener `npm run dev` y copiar `data/bodeguita.db` como respaldo.
2. Al abrir la base, la app aplica `002_clientes_comprobante_codigo`; también se puede ejecutar `npm run db:migrar`.
3. Verificar `openspec`, `npm test` y `npm run test:e2e`.
4. **Reversión:** restaurar la copia de `data/bodeguita.db`. No hay migración de bajada, porque el MVP corre en local y sin datos de terceros.

## Preguntas abiertas

Ninguna que cambie las specs. Si la tienda usa un lector configurado con otro sufijo distinto de Enter, se decidiría en una tarea aparte.
