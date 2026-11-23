# Tareas: MVP 1 de Bodeguita – ventas e inventario

Cada tarea está pensada para un bloque de 2 horas como máximo y dice cómo se verifica que está terminada.

## 1. Base del proyecto

- [x] 1.1 Crear la app Next.js (App Router, TypeScript, Tailwind CSS) con la estructura `src/app`, `src/servidor` y `scripts` descrita en design.md (D10), sin tocar `.gitignore` ni `.env.example`. Verificar que `npm run dev` muestra la página inicial y que `npm run build` termina sin errores.
- [x] 1.2 Configurar Vitest y Playwright con un ejemplo mínimo de cada uno. Verificar que `npm test` y `npx playwright test` ejecutan y pasan.
- [x] 1.3 Avisar al usuario que `.gitignore` no cubre `*.db-wal` ni `*.db-shm` y, solo si lo aprueba, agregarlos. Verificar con `git status` tras crear una base de datos en modo WAL que no aparece ningún archivo de `data/`.

## 2. Base de datos y migraciones

- [x] 2.1 Agregar `better-sqlite3` y el módulo de conexión `server-only` que lee `DATABASE_URL` y aplica los pragmas `foreign_keys`, `WAL` y `busy_timeout` (D1). Verificar con una prueba unitaria que los pragmas quedan activos y que la dependencia instala en Windows.
- [x] 2.2 Crear el aplicador de migraciones SQL numeradas con la tabla `migraciones` y el script `npm run db:migrar`. Verificar con una prueba que aplicar dos veces no repite migraciones.
- [x] 2.3 Escribir la migración inicial con las tablas, `CHECK`, `UNIQUE` e índices de D3, incluido el índice único parcial de nombre activo. Verificar con pruebas que la base de datos rechaza `stock_milesimas < 0`, un `metodo_pago` inválido y una `clave_cobro` repetida.

## 3. Dominio numérico y fechas

- [x] 3.1 Implementar el parser de montos de texto a céntimos y su formateador "S/ 1 234,56" (D2, D9). Verificar con pruebas: "4,20"→420, "4.2"→420, "4,255" se rechaza, negativos se rechazan, 1250→"S/ 12,50" y 123456→"S/ 1 234,56".
- [x] 3.2 Implementar el parser de cantidades a milésimas según la unidad y su formateador. Verificar con pruebas: "0,750" kg→750, "0,2505" kg se rechaza, "1,5" por unidad se rechaza, 480 kg→"0,480 kg" y 3000 por unidad→"3".
- [x] 3.3 Implementar el subtotal de línea y la ganancia por línea con aritmética entera (D2). Verificar con pruebas: 1190 × 0,750 kg = 893, 2 × 420 con costo 350 da ganancia 140, y casos de medio céntimo exacto.
- [x] 3.4 Implementar `rangoUtcDelDiaLima` y el formato de fecha y hora de Lima (D8). Verificar con pruebas de los escenarios "Venta de la noche" y "Venta de la madrugada" de la spec `resumen-diario`.

## 4. Autenticación y roles

- [x] 4.1 Implementar el hash y la verificación de contraseñas con `scrypt` y una comparación en tiempo constante (D6). Verificar con pruebas que la contraseña correcta valida, la incorrecta no y el hash no contiene la contraseña.
- [x] 4.2 Implementar sesiones (crear, leer, invalidar) con el token HMAC en la base de datos y la cookie `httpOnly`, además de `requerirSesion` y `requerirRol`. Verificar con pruebas que una sesión expirada o cerrada no se acepta.
- [x] 4.3 Crear la pantalla de inicio de sesión, el cierre de sesión, el middleware de redirección y el layout `(app)` con menú según rol. Verificar con Playwright los escenarios de inicio, cierre y acceso sin sesión de la spec `acceso-por-rol`.

## 5. Catálogo de productos (dueño)

- [x] 5.1 Implementar el servicio de crear y editar producto: `nombre_busqueda`, unicidad entre activos, unidad no editable si tiene movimientos y movimiento "inicial" al crear, todo con `requerirRol('dueno')`. Verificar con pruebas unitarias los escenarios de crear y editar de la spec `catalogo-productos`.
- [x] 5.2 Crear las pantallas de lista, creación y edición de productos con validación y mensajes en español. Verificar con Playwright que el dueño crea "Azúcar Inventada" y la ve con "S/ 4,20" y "20,000 kg".
- [x] 5.3 Agregar el resaltado y el filtro "Solo stock bajo" en la lista. Verificar con Playwright los escenarios de la spec `inventario` "Producto en el mínimo", "Producto sobre el mínimo" y "Filtrar stock bajo".

## 6. Inventario: ajustes e historial

- [x] 6.1 Implementar el servicio de ajuste de stock: delta con signo, motivo obligatorio, `UPDATE` condicional que impide el negativo y movimiento con usuario y fecha UTC, en una transacción (D3, D4). Verificar con pruebas los escenarios de ajuste de la spec `inventario`, incluido el rechazo por negativo.
- [x] 6.2 Crear el formulario de ajuste y la vista de historial del producto (más reciente primero, en hora de Lima). Verificar con Playwright el escenario "Ajuste por diferencia de balanza".
- [x] 6.3 Agregar una prueba de consistencia: después de una secuencia de altas, ventas y ajustes, `stock_milesimas` es igual a la suma de `delta_milesimas` por producto. Verificar que la prueba pasa.

## 7. Caja y cobro

- [x] 7.1 Implementar la búsqueda de productos para la caja (`buscarProductosParaCaja`, sin costo, sin tildes, solo activos) (D7). Verificar con pruebas que encuentra "Azúcar Inventada" con "azucar" y que el objeto devuelto no tiene ninguna clave de costo.
- [x] 7.2 Implementar el servicio de cobro: validación, agrupación por producto, transacción `IMMEDIATE`, `UPDATE` condicional, venta, líneas con copias de precio y costo, y movimientos (D4). Verificar con pruebas los escenarios "Cobro correcto", "Falla a mitad de la operación", "Carrito vacío", "Mismo producto en varias líneas" y los de stock insuficiente de la spec `caja-ventas`.
- [x] 7.3 Agregar la idempotencia al cobro con `clave_cobro` y `huella_cobro` (D5). Verificar con pruebas: la misma clave con el mismo contenido devuelve la misma venta y no descuenta dos veces; la misma clave con otro contenido o usuario se rechaza; una clave nueva crea otra venta.
- [x] 7.4 Crear la pantalla de caja: buscador, carrito (agregar, sumar, quitar, cantidades por unidad o kg), total mostrado desde el servidor, método de pago y botón Cobrar deshabilitado mientras procesa, con la clave generada al crear el carrito. Verificar con Playwright un cobro completo y que el doble clic registra una sola venta.
- [x] 7.5 Mostrar el error de stock insuficiente conservando el carrito y la clave, y permitir el reintento después del ajuste del dueño. Verificar con Playwright el escenario "Reintento tras el ajuste del dueño".

## 8. Resumen del día

- [x] 8.1 Implementar `resumenDelDia`: total, número de ventas, totales por los cuatro métodos, los 5 productos con mayor importe (desempate por nombre, con el nombre copiado en la venta) y stock bajo, con la ganancia solo si se pide (D7, D8). Verificar con pruebas los escenarios de la spec `resumen-diario`.
- [x] 8.2 Crear la pantalla de resumen. La ganancia se calcula y se renderiza solo para la sesión de dueño, y el día sin ventas muestra "Aún no hay ventas hoy". Verificar con Playwright la vista del dueño (con ganancia) y la del vendedor (sin ganancia).

## 9. Datos de ejemplo

- [x] 9.1 Crear `npm run db:sembrar`: confirma antes de borrar una base de datos existente, crea los usuarios dueño y vendedor desde las variables `E2E_*` (falla si faltan) y crea los 25 productos inventados (unos 6 por kg, algunos con stock bajo) (D11). Verificar que la lista del dueño muestra 25 productos y que el código no contiene credenciales.
- [x] 9.2 Generar las ventas de los últimos 7 días con una semilla fija, usando el servicio de cobro, más algunos ajustes con motivo. Verificar que dos ejecuciones producen los mismos totales, que no hay stock negativo, que la prueba de consistencia 6.3 pasa sobre la base de datos sembrada y que el resumen de hoy muestra datos.
- [x] 9.3 Documentar en `README.md` cómo instalar, configurar `.env.local` a partir de `.env.example`, migrar, sembrar, iniciar y correr las pruebas. Verificar siguiendo los pasos desde un clon limpio.

## 10. Interfaz con shadcn/ui

- [x] 10.1 Inicializar shadcn/ui (`shadcn@4.23.0 init` y `add button card input table badge`) y definir el tema con `--primary` en el verde de marca y los tokens `--warning*` y `--success*`, más controles de 44 px y la variante `warning` del Badge (design.md D12). Verificar que no quedan colores sueltos de Tailwind fuera de `components/ui` y que `npm run build` termina sin errores.
- [x] 10.2 Implementar `productosFrecuentesParaCaja` (hasta 6, ventas distintas en los últimos 7 días de Lima, solo activos, sin costo) y pasarlos a la caja, ocultando la sección si la lista está vacía. Verificar con pruebas unitarias los escenarios de "Productos frecuentes en la caja" de la spec `caja-ventas`.
- [x] 10.3 Rediseñar Caja, Productos, Resumen y login con Button, Card, Input, Table y Badge, conservando nombres accesibles y `data-testid`. El método de pago elegido se marca con radio nativo, relleno y ✓, y el stock bajo con un Badge con texto e ícono. Verificar que las 21 pruebas E2E pasan sin cambios.
- [x] 10.4 Revisar el diseño en celular (390 px) y escritorio (1280 px). Verificar con un script de Playwright que la página no se desplaza horizontalmente y que en la caja no hay botones ni opciones de pago de menos de 44 px.

## 11. Integración y seguridad

- [x] 11.1 Prueba E2E de acceso: con sesión de vendedor, invocar directamente las acciones de crear producto, editar precio y ajustar stock, y abrir `/productos`. Todas deben responder "No tienes permiso para esta acción" sin cambios en los datos. Verificar que la prueba pasa.
- [x] 11.2 Prueba E2E de filtración: con sesión de vendedor, recorrer la caja y el resumen capturando las respuestas de red y verificar que ninguna contiene las claves `costo` ni `ganancia`. Verificar que la prueba pasa.
- [x] 11.3 Revisión de seguridad: (a) cada server action y cada página de `(app)` llama a `requerirSesion` o `requerirRol` al inicio; (b) ningún Client Component recibe filas completas de la base de datos; (c) el cobro no usa precios, totales ni rol enviados por el cliente; (d) las consultas SQL usan parámetros y nunca concatenación; (e) la cookie es `httpOnly` y `sameSite`, y la base de datos guarda el HMAC del token y no el token; (f) no hay claves, tokens ni datos reales en archivos versionados ni en logs (`git grep` de patrones de secreto); (g) `.env*.local` y `data/*.db*` quedan fuera de git. Verificar dejando el checklist completo con hallazgos y correcciones anotados en esta tarea.

## Notas de implementación

- 2.2: las migraciones se definen como texto SQL dentro de `src/servidor/db/migraciones.ts` (no en archivos `.sql` sueltos) para que viajen en el bundle del servidor de Next.js. Se mantiene la tabla `migraciones` y el comando `npm run db:migrar`.
- 11.3, resultado de la revisión de seguridad:
  - (a) Las 6 server actions de caja y productos pasan por `ejecutarAccion` con rol explícito. `iniciarSesion` es pública por diseño y `cerrarSesion` solo invalida la cookie propia. Las 6 páginas llaman a `exigirUsuarioPagina` y las de productos además comprueban el rol de dueño.
  - (b) La caja solo recibe `ProductoCaja` (sin costo), tanto en la búsqueda como en los frecuentes; una prueba unitaria verifica las claves exactas de cada frecuente. El resumen se renderiza íntegro en el servidor. Los formularios del dueño reciben solo textos ya formateados.
  - (c) El cobro solo lee clave, método y líneas (producto y cantidad); hay pruebas unitarias y E2E para precios alterados y reenvíos.
  - (d) No hay SQL con interpolación en `src/` ni en `scripts/`.
  - (e) La cookie es `httpOnly`, `sameSite=lax` y `secure` en producción. La base guarda el HMAC-SHA256 del token.
  - (f) `git grep` de patrones de secreto: sin hallazgos. Las credenciales salen de `.env.local`, que está ignorado.
  - (g) `.env.local`, `data/*.db`, `*.db-wal`, `*.db-shm` y `test-results/` quedan ignorados.
  - Pendiente aceptado para el MVP local: no hay límite de intentos de inicio de sesión.
