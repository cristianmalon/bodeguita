# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Bodeguita es una app web para una tienda de esquina: caja (ventas), productos e inventario, y resumen del día con un asistente de consultas para el dueño. Usa Next.js 15 (App Router), TypeScript, Tailwind CSS 4, shadcn/ui y SQLite local con `better-sqlite3`. Corre solo en local, sin despliegue.

## Comandos

```bash
npm install
npm run dev                  # http://localhost:3000
npm run build && npm start
npx tsc --noEmit             # chequeo de tipos (no hay ESLint configurado)

npm run db:migrar            # aplica migraciones (la app también migra al abrir la base)
npm run db:sembrar           # BORRA la base y carga datos de ejemplo; pide confirmación
npm run db:sembrar -- --si   # sin confirmación

npm test                                   # Vitest (tests/unit)
npx vitest run tests/unit/cobro.test.ts    # un archivo
npx vitest run -t "doble clic"             # por nombre de prueba
npm run test:e2e                           # Playwright (tests/e2e)
npx playwright test tests/e2e/caja.spec.ts -g "stock insuficiente"   # una prueba E2E
```

- Las E2E siembran `data/e2e.db`, ejecutan `npm run build` y levantan `next start` en el puerto 3100. **Detén `npm run dev` antes de compilar o de correr las E2E.** Las dos usan la carpeta `.next`, y compilar deja al servidor de desarrollo sin CSS. Si pasa, borra `.next` y reinicia `npm run dev`.
- La configuración local va en `.env.local`, a partir de `.env.example`: `DATABASE_URL`, `AUTH_SECRET` (32 caracteres o más), las credenciales `E2E_*` y las del asistente (`LLM_MOCK`, `ANTHROPIC_API_KEY`, `ASISTENTE_*`; ver README). Esas credenciales sirven para dos cosas: `db:sembrar` crea con ellas los usuarios dueño y vendedor, y las E2E inician sesión con ellas.

## Arquitectura

Todo el código de servidor vive en `src/servidor/` y está marcado `server-only`. Las capas, de adentro hacia afuera:

- **`dominio/`**: funciones puras, sin base de datos. Dinero, cantidades, fechas de Lima, métodos de pago, comprobantes, documentos (DNI o RUC y su versión enmascarada) y errores. Los componentes de cliente también las importan (formateo).
- **`db/`**: conexión singleton (`obtenerDb`). Aplica los pragmas `foreign_keys`, `WAL` y `busy_timeout` y luego las migraciones, que están en `migraciones.ts` como texto SQL (no en archivos `.sql`). Una migración que reconstruye una tabla referenciada (SQLite no permite cambiar un `CHECK`) lleva `desactivarClavesForaneas: true`: el pragma se apaga fuera de la transacción, se corre `foreign_key_check` antes del `COMMIT` y se vuelve a encender.
- **`auth/`**: contraseñas con `scrypt`, sesiones (token aleatorio en una cookie `httpOnly`; en la base solo se guarda su HMAC con `AUTH_SECRET`) y `asegurarRol`.
- **`servicios/`**: casos de uso (productos, inventario, clientes, cobro y resumen). Reciben `(db, usuario, …)` y **verifican el rol ellos mismos** con `asegurarRol`.
- **`asistente/`**: el asistente del dueño. `consultas.ts` tiene las cinco consultas de solo lectura, que corren sobre `obtenerDbLectura()` (conexión `readonly`; `prepararLectura` rechaza sentencias que escriben) y devuelven montos ya formateados, sin clientes ni costos. `simulado.ts` (`LLM_MOCK=true`) y `real.ts` (bucle de herramientas con la interfaz `ModeloAsistente`; el SDK solo está en `modelo-anthropic.ts`) usan esas mismas consultas. `servicio.ts` valida el rol, la entrada y la configuración, reserva el cupo diario (`asistente_uso`) y filtra secretos de la salida. Nunca registres el texto de preguntas, respuestas ni resultados.
- **`web/`**: el puente con Next.js. `exigirUsuarioPagina()` para las páginas y `ejecutarAccion(roles, fn)`, que envuelve **toda** server action: valida la sesión y el rol, convierte `ErrorNegocio` en `{ ok: false, error }` y oculta los errores inesperados. Estos se registran con `registrarErrorInesperado`, que escribe solo la acción, el tipo de error y su código: nunca el mensaje ni los argumentos, que podrían traer nombres o documentos de clientes.

Las rutas están en `src/app/`: `login/` y el grupo `(app)/`, que contiene caja, productos (solo dueño) y resumen. Cada ruta tiene sus server actions en `acciones.ts`. El middleware solo redirige las páginas si falta la cookie (las server actions pasan, y `ejecutarAccion` responde "Tu sesión expiró…"); la autorización real ocurre en el servidor de Node.

### Invariantes que atraviesan varios archivos

- **Montos y cantidades:** el dinero se guarda en céntimos enteros. Las cantidades se guardan en milésimas para todos los productos (1 unidad = 1000, 0,750 kg = 750). El texto del usuario se convierte a entero sin pasar por `float` y nunca se redondea en silencio. Cada línea se redondea al céntimo con la mitad hacia arriba (`importeLinea`), y el total es la suma de las líneas. Los montos se muestran como `S/ 1 234,56`, con un formateador propio, porque `Intl` usa punto decimal.
- **Stock:** `productos.stock_milesimas` tiene un `CHECK >= 0`, y `movimientos_stock` es el historial. Ambos se escriben en la misma transacción `IMMEDIATE`, y el descuento es un `UPDATE … WHERE stock_milesimas >= ?`. La suma de los movimientos siempre debe igualar el stock; `productosDescuadrados()` lo verifica.
- **Cobro idempotente:** el cliente genera una `clave_cobro` (UUID) al crear el carrito; la columna es `UNIQUE`. La misma clave con el mismo contenido (`huella_cobro`) devuelve la venta existente; con otro contenido, se rechaza. El cliente solo envía clave, método de pago, `clienteId`, comprobante y líneas (producto y cantidad); sin cliente ni comprobante, el servidor usa "Cliente varios" (id 1) y Boleta. La huella incluye cliente y comprobante. Precio, costo, total y los datos del cliente los lee el servidor, y la venta copia el nombre, el precio y el costo vigentes, más el nombre y documento del cliente y el tipo de comprobante. La factura exige un cliente con RUC; lo validan el servidor y un `CHECK` de la tabla.
- **Costos y documentos ocultos al vendedor:** hay consultas separadas por audiencia. `ProductoCaja` no tiene costo ni código de barras; `ClienteCaja` lleva `documentoVisible`, que el servidor enmascara para el vendedor ("DNI ••••0001"), y la búsqueda por documento exige el número completo. `resumenDelDia` solo agrega `gananciaCentimos` si la sesión es de dueño. Nunca pases una fila completa de la base a un componente de cliente: todo lo que recibe como prop viaja serializado al navegador. Hay una E2E que revisa las respuestas de red.
- **Métodos de pago:** `efectivo`, `billetera` (se muestra "Yape / Plin") y `tarjeta`. Las ventas antiguas con `yape` o `plin` se convirtieron a `billetera` en la migración `002`.
- **Código de barras:** opcional, de 8 a 14 dígitos, único entre todos los productos (activos o no) y comparado tal cual. En la caja, un código + Enter en el buscador lo agrega (`buscarPorCodigoParaCaja`; `puedeRegistrar` lo decide el servidor según el rol). Los productos por kg abren el panel "Kilos de X".
- **Hora de Lima:** las fechas se guardan como texto ISO en UTC. "Hoy" es el día calendario de Lima (UTC−5, sin horario de verano), y `rangoUtcDelDiaLima` da sus límites.

### Interfaz

- Los componentes de shadcn/ui (plantilla base-nova, sobre `@base-ui/react`) están en `src/components/ui`, con tamaños ajustados a 44 px como mínimo. `Badge` necesita `"use client"` porque usa un hook de Base UI; sin esa directiva, en producción las páginas de servidor fallan con `a[d] is not a function`.
- Los colores salen solo de los tokens de `globals.css` (`primary` = verde de marca, `warning*`, `success*`, `destructive`…). No uses colores sueltos de Tailwind.
- Las E2E dependen de los nombres accesibles y de los `data-testid`. Si los cambias, actualiza las pruebas:
  - **Caja:** "Buscar producto", "Agregar X", "Quitar X", "Cantidad de X", los accesos "Frecuente: X" (el prefijo es texto oculto, para no chocar con "Agregar X"), "Kilos de X", "Registrar producto con este código", `linea-carrito` y, en la barra inferior, `total` y "Cobrar" (abre la hoja).
  - **Hoja de cobro:** el diálogo "Cobro", los grupos de radios "Cliente", "Comprobante" ("Boleta" o "Factura") y "Método de pago" ("Efectivo", "Yape / Plin" o "Tarjeta"), "Buscar cliente", "Agregar cliente", "Nombre del cliente", "Guardar", `total-cobro` y "Confirmar cobro", que es el único que registra la venta.
  - **Productos:** "Código de barras", `fila-producto`, `stock-actual` y `movimiento`.
  - **Asistente** (en el resumen, solo dueño): la región "Asistente", los botones "Más vendidos de la semana", "Horas de más ventas", "Qué reponer", "Ganancia de hoy", "Preguntar" y "Reporte con IA", el campo "Pregunta para el asistente", el grupo "Periodo del reporte" ("Hoy" o "Últimos 7 días"), `respuesta-asistente` y `preguntas-restantes`. Las E2E corren con `LLM_MOCK=true` y sin clave (`playwright.config.ts`), y verifican los textos fijos del modo simulado.

### Pruebas

- **Vitest** (`vitest.config.mts`): usa el alias `@` → `src` y reemplaza `server-only` por un stub. `tests/soporte/db.ts` crea una base SQLite temporal por prueba, con usuarios y productos inventados.
- **Scripts:** corren con `tsx --conditions=react-server` para que `server-only` no falle fuera de Next.js.
- **Respuestas de server actions en Playwright:** son `text/x-component` sin `charset`, y `response.text()` las decodifica como Windows-1252. No compares caracteres que no sean ASCII (por ejemplo "•") contra esos cuerpos.
- **Formularios con `useActionState`:** React 19 vacía el formulario después de cada envío, incluso cuando hay error. En una E2E, vuelve a llenarlo antes de cada intento.

## Reglas del proyecto

- La interfaz, los mensajes y los artefactos se escriben en español. Los montos van en soles con formato `S/ 12,50`, y solo los productos por kg usan cantidades decimales.
- Hay dos roles. El **dueño** administra productos, ajusta el stock con motivo y ve el resumen y la ganancia. El **vendedor** vende, ve el resumen sin ganancia, no ve costos y no cambia precios. Todo acceso se valida en el servidor con la sesión, nunca con datos que envía el cliente.
- Nunca vendas más que el stock, tampoco en kg: la venta completa se rechaza con "No hay stock suficiente de X: quedan N". Un doble clic en "Cobrar" abre una sola hoja y un doble clic en "Confirmar cobro" registra una sola venta.
- Usa solo datos inventados. Nunca escribas claves, tokens ni datos reales en archivos ni en la salida. No modifiques `.gitignore` ni `.env.example` sin avisar.
- Quedan fuera del MVP 1: fiado, compras y proveedores, cierre de caja, boletas electrónicas, varias tiendas y despliegue. Del asistente quedan fuera la voz, escribir en la base, la memoria entre conversaciones y la búsqueda con vectores.

## OpenSpec

Los requisitos vigentes están en `openspec/specs/<capacidad>/spec.md`: `acceso-por-rol`, `catalogo-productos`, `inventario`, `caja-ventas`, `clientes` y `resumen-diario` (más `asistente-dueno` cuando se archive el cambio `asistente-dueno-reportes`). Los escenarios usan el formato `**DADO** (GIVEN)` / `**CUANDO** (WHEN)` / `**ENTONCES** (THEN)`, que pasa `openspec validate --strict`. Los cambios nuevos se trabajan con las skills `openspec-*` (explore → propose → apply → archive). Las reglas por artefacto están en `openspec/config.yaml`. Los cambios terminados se guardan en `openspec/changes/archive/`.
