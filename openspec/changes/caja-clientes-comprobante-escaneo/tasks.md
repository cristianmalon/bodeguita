# Tareas: caja con clientes, comprobante y escaneo

Cada tarea está pensada para un bloque de 2 horas como máximo y dice cómo se verifica. Antes de correr las E2E, detén `npm run dev`, porque las dos usan la carpeta `.next`.

## 1. Migración y métodos de pago

- [x] 1.1 Agregar a `aplicarMigraciones` la marca `desactivarClavesForaneas` (D1): desactiva `PRAGMA foreign_keys` fuera de la transacción, corre `foreign_key_check` antes del `COMMIT` y lo vuelve a activar. Verificar con una prueba unitaria que una migración con la marca deja `foreign_keys = 1` y hace rollback si `foreign_key_check` encuentra filas.
- [x] 1.2 Escribir la migración `002_clientes_comprobante_codigo`: tabla `clientes` con "Cliente varios", `productos.codigo_barras` con su `CHECK` e índice único parcial, y la reconstrucción de `ventas` con el método, el cliente y el comprobante nuevos (D1). Verificar con una prueba sobre una base 001 con ventas `yape` y `plin`: quedan en `billetera`, con `cliente_id = 1` y `boleta`, sin perder líneas ni movimientos, y la base rechaza `yape`, una factura sin RUC y un código de 7 dígitos.
- [x] 1.3 Cambiar `dominio/pagos.ts` a `efectivo`, `billetera` y `tarjeta` ("Yape / Plin"), y crear `dominio/comprobantes.ts` y `dominio/documentos.ts` (D2). Ajustar las pruebas unitarias de cobro y resumen que usan `yape` o `plin`. Verificar que `npm test` pasa.
- [x] 1.4 Actualizar las E2E que rompe el cambio de nombres de método: en `caja.spec.ts`, "Yape" y "Plin" pasan a "Yape / Plin"; en `caja-frecuentes-pago.spec.ts`, el escenario usa 3 métodos y "Yape / Plin"; en `resumen.spec.ts`, `metodo-billetera`. Verificar que `npx playwright test` pasa completo.

## 2. Clientes

- [x] 2.1 Implementar `servicios/clientes.ts` con `crearCliente` y `buscarClientes` (D4): formato de DNI y RUC sin recortar espacios ni guiones, documento único, nombre reservado, `claveAlta` idempotente, búsqueda por nombre sin tildes o por documento completo, y documento enmascarado para el vendedor. Verificar con pruebas unitarias todos los escenarios de la spec `clientes`, salvo los de la hoja de cobro, incluidos el RUC de 10 y 12 dígitos, los espacios y guiones, la repetición de la misma `claveAlta` (un solo cliente) y que la respuesta al vendedor no contiene el documento completo.
- [x] 2.2 Cambiar `ejecutarAccion` para que registre solo la acción, `error.name` y `error.code` (D8). Verificar con una prueba que captura `console.error` y provoca un fallo al crear el cliente "Rosa Inventada" (DNI "00000001"): el log no contiene ni el nombre ni el documento.
- [x] 2.3 Agregar `buscarClientesAccion` y `crearClienteAccion` en `caja/acciones.ts` con `ejecutarAccion(["dueno", "vendedor"], …)`. Verificar con una prueba unitaria del servicio que sin usuario se rechaza, y con `npx tsc --noEmit`.

## 3. Cobro con cliente y comprobante

- [x] 3.1 Ampliar `cobrar` con `clienteId` y `comprobante` (D3): validar en el servidor, exigir RUC para la factura, copiar nombre, documento y tipo, e incluir cliente y tipo en la huella. Verificar con pruebas unitarias los escenarios de "Comprobante y cliente de la venta" y de "Reutilización de la clave con otro contenido" (cambiar solo el cliente o solo el tipo se rechaza), y que "Cobrar sin método de pago" sigue respondiendo "Elige un método de pago".
- [x] 3.2 Hacer que `cobrarAccion` acepte `clienteId` y `comprobante`, y enviar temporalmente "Cliente varios" y Boleta desde la caja actual para no romperla antes del grupo 6. Verificar que `npx playwright test tests/e2e/caja.spec.ts` pasa, incluida la prueba que reenvía la petición capturada.

## 4. Código de barras en productos

- [x] 4.1 Agregar `codigoBarras` a `crearProducto` y `editarProducto`, con validación, valor vacío como `NULL` y traducción del `UNIQUE` (D5), y crear `buscarPorCodigoParaCaja` con `puedeRegistrar` según el rol. Verificar con pruebas unitarias los escenarios de "Código de barras del producto" y los estados encontrado, inactivo y no registrado para el vendedor y para el dueño.
- [x] 4.2 Agregar el campo "Código de barras" al formulario de producto y la precarga validada de `/productos/nuevo?codigo=…`. Verificar con una E2E del dueño que crea un producto con código, lo edita y lo deja vacío, y que `?codigo=abc` deja el campo vacío.

## 5. Caja: buscador y escaneo

- [x] 5.1 Ocultar los frecuentes mientras el buscador tiene texto y mostrarlos en 3 columnas (D6). Verificar con una E2E que la sección desaparece al escribir "arroz" y vuelve al borrar, y que a 390 px los 6 accesos ocupan 2 filas de 3.
- [x] 5.2 Implementar el escaneo: Enter con un código de 8 a 14 dígitos, `buscarPorCodigoAccion`, un producto por unidad (repetir suma 1), el panel "Kilos de X" para kg, los mensajes de no registrado e inactivo, y la vuelta del foco al buscador después de cada acción de agregar (D6). Verificar con E2E: escanear dos veces un producto por unidad (cantidad 2 y el buscador vacío y enfocado), un producto por kg con "0,750", y "arroz" + Enter que no agrega nada.
- [x] 5.4 Completar el panel de kilos (D6): validar más que 0 y hasta 3 decimales, sumar a la línea existente, "Cancelar", y Enter con un código válido que cancela el panel y procesa el código nuevo. Verificar con E2E los escenarios de "Kilos al escanear un producto por kg" (suma a 0,750 kg, cancelar, "0" y "0,2505" rechazados, y un código nuevo con el panel abierto).
- [x] 5.3 Mostrar al dueño el botón "Registrar producto con este código" que lleva a `/productos/nuevo?codigo=…`. Verificar con E2E que el vendedor ve solo el mensaje y que el dueño, al pulsar el botón, llega al formulario con el código escrito.

## 6. Caja: barra inferior y hoja de cobro

- [x] 6.1 Instalar `Sheet` (`npx shadcn@4.23.0 add sheet`), crear la barra inferior con el total y "Cobrar" (sin "Ir al carrito"), visible también con el carrito vacío, y sacar del carrito el total, el método y "Cobrar" (D7). Verificar con `npx tsc --noEmit`, con `npm run build`, con una E2E que ve la barra en "S/ 0,00" con "Cobrar" deshabilitado, y revisando que la página no se desplaza horizontalmente a 390 px.
- [x] 6.2 Construir la hoja de cobro: cliente con búsqueda y "Agregar cliente", comprobante, métodos en una fila con Efectivo por defecto, total, errores y "Confirmar cobro". Conservar lo elegido al cerrar y reiniciarlo tras la venta. Verificar con E2E la apertura y el cierre sin cobrar (Tarjeta se conserva), una factura sin RUC rechazada, Factura y luego un cliente sin RUC (aviso y sin venta), una factura con un cliente con RUC creado desde la hoja, el doble clic en "Guardar" del cliente (uno solo), el documento enmascarado para el vendedor y un escaneo con la hoja abierta que se ignora.
- [x] 6.3 Actualizar las E2E existentes al flujo nuevo: en `caja.spec.ts`, el cobro completo (sin el paso "Elige un método de pago" en la interfaz), el doble clic sobre "Confirmar cobro", el reenvío de la petición y el reintento por stock; en `caja-frecuentes-pago.spec.ts`, el método con Efectivo marcado al inicio; en `seguridad.spec.ts`, la prueba de filtración, revisando también que las respuestas del resumen no traen documentos de clientes. Verificar que `npx playwright test` pasa completo.

## 7. Resumen, datos de ejemplo y documentación

- [x] 7.1 Mostrar los 3 métodos en el resumen (`metodo-efectivo`, `metodo-billetera`, `metodo-tarjeta`) (D9). Verificar con una prueba unitaria del escenario "Ventas anteriores con Yape y Plin" y con `resumen.spec.ts`.
- [x] 7.2 Actualizar `scripts/sembrar.ts` con los códigos del prefijo 200 en unos 18 productos, 5 clientes inventados y ventas con Boleta, Factura y los tres métodos (D10). Verificar que dos ejecuciones dan los mismos totales, que la consistencia del stock sigue en OK y que ningún cliente sembrado sin RUC tiene una factura.
- [x] 7.3 Actualizar `CLAUDE.md` (los nombres accesibles "Cobrar", "Confirmar cobro" y "Yape / Plin", la hoja de cobro, el escaneo y la migración con `desactivarClavesForaneas`) y `README.md` (el respaldo de la base antes de migrar y el lector con Enter). Verificar releyendo los comandos documentados contra `package.json`.

## 8. Revisión de seguridad

- [x] 8.1 Revisar los cambios con el subagente `code-reviewer` y a mano:
  - (a) `crearClienteAccion`, `buscarClientesAccion` y `buscarPorCodigoAccion` pasan por `ejecutarAccion` y sus servicios llaman a `asegurarRol`;
  - (b) el cobro no toma el nombre ni el documento del cliente, el precio, el total ni el rol desde la petición, y la factura se valida en el servidor;
  - (c) `puedeRegistrar` sale de la sesión;
  - (d) toda la SQL nueva usa parámetros y `escaparLike`;
  - (e) los logs no tienen nombres ni documentos de clientes (2.2);
  - (f) ni `ProductoCaja` ni las respuestas del resumen traen costo, ganancia ni documentos de clientes, y al vendedor el documento solo le llega enmascarado;
  - (g) los datos de ejemplo usan solo códigos y documentos ficticios, y no hay claves ni `.env*` en el diff.
  
  Verificar dejando anotados en esta tarea los hallazgos y sus correcciones, y con `npm test` y `npx playwright test` pasando.

## 9. Productos agotados

- [x] 9.1 Excluir de `productosFrecuentesParaCaja` los productos con stock 0 (D12). Verificar con una prueba unitaria del escenario "Producto agotado no aparece en frecuentes" y que las pruebas de frecuentes existentes siguen pasando.
- [x] 9.2 Mostrar "Agotado" en los resultados con stock 0, con "Agregar" deshabilitado y el motivo asociado (`aria-describedby`), y el aviso "X está agotado" al escanear un producto con stock 0 (D12). Verificar con E2E los escenarios "Producto agotado en la búsqueda" y "Escanear un producto agotado".
- [x] 9.3 Implementar `limitarAlStock` y aplicarla al escribir la cantidad, al volver a agregar y al sumar kilos, con el aviso "Solo quedan N" asociado a la línea (D12). Verificar con pruebas unitarias de `limitarAlStock` (unidad y kg) y con E2E los escenarios de cantidad por unidad, por kg, volver a agregar en el máximo y kilos sumados.
- [x] 9.4 Rehacer la E2E "stock insuficiente por kg…" de `caja.spec.ts` según el escenario "Stock bajó después de armar el carrito": armar el carrito con 0,500 kg cuando el stock es 0,500, bajar el stock a 0,480 desde la sesión del dueño, confirmar y esperar el rechazo, y luego reajustar y reintentar. Revisar también las E2E que esperan 6 frecuentes o usan el primer frecuente. Verificar que `npx playwright test` pasa completo.
- [x] 9.5 Revisión de seguridad de este grupo con el subagente `code-reviewer` y a mano: el stock sigue validándose en el servidor (ningún valor del cliente decide el cobro), `ProductoCaja` no gana campos nuevos y los avisos no filtran datos. Verificar dejando los hallazgos anotados en esta tarea y con `npm test` y `npx playwright test` pasando.

## Notas de implementación

- **3.1:** si una petición de cobro llega sin `clienteId` o sin `comprobante`, el servidor usa "Cliente varios" y Boleta, los mismos valores por defecto de la caja. Un valor inválido se rechaza. El método de pago no tiene valor por defecto en el servidor ("Elige un método de pago").
- **6.1:** `npx shadcn add sheet` pedía sobrescribir `button.tsx`, que tiene los tamaños de 44 px. Se canceló y `sheet.tsx` se escribió con el contenido oficial del registro (`shadcn view sheet`), con `XIcon` de lucide, el botón de cerrar en 44 px y la etiqueta "Cerrar". No se agregan dependencias.
- **6.2:** la hoja ignora un clic fuera de ella durante los primeros 600 ms después de abrirse, para que un doble clic en "Cobrar" no la cierre (escenario "Doble clic en Cobrar").
- **8.1, resultado de la revisión de seguridad** (subagente `code-reviewer` y checklist a mano):
  - Sin hallazgos en (a) a (g): las acciones nuevas pasan por `ejecutarAccion` y `asegurarRol`; el cobro lee el cliente, los precios y el total de la base; `puedeRegistrar` sale de la sesión; la SQL usa parámetros y `escaparLike`; los logs no tienen datos personales; al vendedor no le llegan costo, ganancia, código ni el documento completo; y los datos de ejemplo son ficticios, sin claves ni `.env*` en el diff.
  - **[important] corregido:** los errores de la búsqueda de productos se guardaban en el estado del cobro y, después del bloque 2, ya no se mostraban con la hoja cerrada. Ahora tienen su propio estado (`errorBusqueda`) y se muestran con `MensajeError` bajo el buscador.
  - **[nit] corregidos:** `registro.ts` importa `server-only`; el error del panel de kilos queda asociado a su campo (`aria-invalid` y `aria-describedby`); la búsqueda de clientes descarta respuestas de un texto anterior.
  - **[nit] pendientes** (mejoras fuera de la spec): deshabilitar "Confirmar cobro" mientras el total se recalcula o si la cotización falló (el servidor igual cobra el monto correcto o rechaza la venta), y anunciar con `aria-live` cada producto agregado por escaneo y el resultado de la búsqueda de clientes.
- **9.5, resultado de la revisión de seguridad del grupo 9** (subagente `code-reviewer` y checklist a mano):
  - Sin hallazgos de seguridad: el cobro sigue validando el stock en el servidor (`UPDATE … WHERE stock_milesimas >= ?`) y ni el tope ni el aviso se envían ni deciden la venta; `ProductoCaja` no gana campos; la única SQL modificada (`AND p.stock_milesimas > 0`) es una constante; los avisos solo usan nombre y stock, que la caja ya mostraba.
  - **[important] corregido:** el aviso "Solo quedan N" se creaba junto con su región viva y los lectores de pantalla podían no anunciarlo. Ahora la región (`aria-live="polite"`) está siempre montada en cada línea, y el texto se reemplaza en cada recorte para que también se anuncie al repetirse. Una E2E verifica que la región existe vacía antes del recorte.
  - **[nit] corregido:** volver a agregar un producto por kg ahora actualiza el stock conocido de su línea.
  - **[nit] aceptado:** "agregar desde frecuentes" espera la cantidad "1" y "Tres columnas en celular" espera 6 frecuentes. Dependen del stock que dejan los datos de ejemplo y otras E2E; con la siembra actual pasan, pero si cambian los datos de ejemplo hay que revisarlas.
  - Implementación: una línea nueva conserva la cantidad "1" cuando el stock alcanza, y solo se recorta (con aviso) si no alcanza. Al agregar un producto por kg con menos de 1 kg en stock, la línea queda en el stock disponible y avisa.
