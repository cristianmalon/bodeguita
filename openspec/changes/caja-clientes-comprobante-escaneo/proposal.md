# Propuesta: caja con clientes, comprobante y escaneo

## Por qué

La caja del MVP 1 ya cobra bien, pero le faltan cosas que la tienda necesita cada día:
- No registra a quién se le vende, ni si el comprobante es boleta o factura. Una factura necesita el RUC del cliente.
- Yape y Plin son, para la tienda, el mismo tipo de pago: billetera digital. Tenerlos separados ocupa espacio y obliga a elegir de más.
- El vendedor busca cada producto escribiendo su nombre, aunque la mayoría de los productos tiene código de barras y un lector USB lo escribiría solo.
- En el celular, la caja obliga a bajar hasta el carrito para cobrar.

## Qué cambia

- **Buscador:** al escribir se oculta la sección "Frecuentes" y vuelve a aparecer al borrar el texto. Los frecuentes se muestran en 3 columnas. El campo de búsqueda conserva el foco para poder escanear un producto tras otro.
- **Barra inferior y hoja de cobro:** la barra inferior de la caja muestra solo el total y un botón **Cobrar**; ya no tiene "Ir al carrito". Cobrar abre una hoja de cobro con cliente, comprobante y método de pago, y el botón **Confirmar cobro** registra la venta. Un doble clic o un reintento siguen registrando una sola venta.
- **Métodos de pago:** pasan a ser Efectivo, "Yape / Plin" y Tarjeta, en una sola fila, con Efectivo marcado por defecto. "Yape / Plin" se guarda como **billetera digital**. Las ventas anteriores registradas con Yape o Plin pasan a billetera digital y el resumen del día muestra 3 métodos. **BREAKING** para quien lea el método guardado en la base de datos.
- **Clientes:** una tabla de clientes con nombre y documento (DNI de 8 dígitos o RUC de 11, validado solo por formato). Existe un cliente por defecto, "Cliente varios", que no se puede editar. La hoja de cobro tiene un selector con búsqueda y, si el cliente no aparece, la opción **Agregar cliente** en la misma hoja, que lo deja seleccionado. El vendedor y el dueño pueden crear clientes.
- **Comprobante:** Boleta por defecto, o Factura. La factura exige un cliente con RUC. La venta guarda una copia del nombre y del documento del cliente y del tipo de comprobante. La huella del cobro incluye el cliente y el tipo.
- **Código de barras:** cada producto puede tener un código opcional y único, de solo dígitos y entre 8 y 14 caracteres, que el dueño edita en el formulario de producto.
  - En la caja, un código exacto seguido de Enter agrega el producto al carrito. Si el producto es por kg, la caja pide los kilos.
  - Si el código no existe, el vendedor ve "El código X no está registrado. Avisa al dueño para que lo registre". El dueño ve además un botón que abre el formulario de producto con el código ya escrito.
- **Productos agotados:** en la búsqueda, un producto con stock 0 muestra "Agotado" y su botón "Agregar" se deshabilita con ese motivo visible. Escanearlo muestra "X está agotado" y no lo agrega. Los frecuentes excluyen los productos sin stock. La cantidad de una línea no puede superar el stock disponible: queda en el máximo y avisa "Solo quedan N" (también en kg). El servidor sigue rechazando el cobro si el stock bajó después de armar el carrito.
- **Datos de ejemplo:** códigos de barras y clientes inventados.

## Capacidades

### Capacidades nuevas

- `clientes`: registro de clientes (nombre y documento), el cliente por defecto "Cliente varios", la búsqueda y la creación desde la caja por el vendedor o el dueño.

### Capacidades modificadas

- `caja-ventas`:
  - **Requisitos que cambian:** los métodos de pago, que ahora son tres con Efectivo por defecto; los frecuentes, que se ocultan al buscar y van en 3 columnas; el cobro, que pasa por la hoja de cobro con "Confirmar cobro"; el reintento después de un ajuste; y la protección contra doble envío, cuya huella ahora incluye cliente y comprobante.
  - **Requisitos nuevos:** comprobante y cliente de la venta, agregar productos por código de barras, kilos al escanear un producto por kg y productos agotados (los frecuentes y el stock insuficiente también reflejan los agotados).
- `catalogo-productos`: nuevo requisito de código de barras opcional y único, que el dueño puede editar.
- `resumen-diario`: los indicadores por método de pago pasan de cuatro métodos a tres (Efectivo, Yape / Plin y Tarjeta).

## Fuera de alcance

Sigue fuera de alcance lo que ya lo estaba en el proyecto: fiado, compras y proveedores, cierre de caja, asistente de IA, boletas electrónicas, varias tiendas y despliegue.

Además, para este cambio:

- Lectura de códigos con la cámara del celular. Solo se usa un lector que escribe como teclado, o la digitación manual.
- Comprobantes electrónicos válidos ante la autoridad tributaria, su envío o su representación impresa oficial.
- Numeración oficial de boletas y facturas (series y correlativos).
- Cálculo o desglose de IGV.
- Edición y baja de clientes, y validación del DNI o RUC contra fuentes externas, como su dígito verificador o un padrón.
- Registrar datos personales de clientes (nombre o documento) en los logs.
- Equiparar códigos de barras con ceros a la izquierda (por ejemplo, UPC-A de 12 dígitos y EAN-13 con un 0 delante): se comparan tal cual.
- Etiquetas de balanza con el peso o el precio dentro del código de barras.
- Impedir nombres de cliente duplicados sin documento: se permiten.

## Impacto

- **Base de datos:** una migración nueva que agrega la tabla `clientes` con el cliente "Cliente varios", la columna `productos.codigo_barras` con índice único, y en `ventas` el cliente, sus copias y el tipo de comprobante. También cambia el `CHECK` de `ventas.metodo_pago` a `efectivo`, `billetera` y `tarjeta`, convirtiendo las ventas guardadas con Yape o Plin. Como SQLite no permite cambiar un `CHECK`, hay que reconstruir la tabla `ventas`.
- **Código:**
  - el servicio de cobro (validación del cliente y el comprobante, y la huella);
  - un servicio nuevo de clientes;
  - el servicio de productos (código de barras y búsqueda exacta por código);
  - el resumen (tres métodos);
  - la pantalla de caja (hoja de cobro, escaneo y frecuentes);
  - el formulario de producto, que también acepta un código precargado por URL;
  - el script de datos de ejemplo.
- **Interfaz:** un componente nuevo de shadcn/ui, Sheet, para la hoja de cobro.
- **Pruebas E2E existentes que se verán afectadas:**
  - `tests/e2e/caja.spec.ts`:
    - "cobro completo con total del servidor": "Cobrar" ahora abre la hoja, el cobro se hace con "Confirmar cobro", "Yape" pasa a llamarse "Yape / Plin" y ya no se puede probar "Elige un método de pago" porque Efectivo viene marcado.
    - "doble clic en Cobrar registra una sola venta": el doble clic pasa a "Confirmar cobro".
    - "la misma clave reenviada varias veces…": cambia el método "Plin" y el botón, y la petición capturada debe incluir el cliente y el comprobante.
    - "stock insuficiente por kg…": cambian "Efectivo" y "Cobrar" del primer intento y del reintento.
  - `tests/e2e/caja-frecuentes-pago.spec.ts`:
    - "el método elegido se anuncia como marcado…": ahora hay 3 métodos con Efectivo marcado al inicio, y "Yape" pasa a ser "Yape / Plin".
    - "agregar desde frecuentes…": la sección se oculta al buscar, así que al volver a "Agregar" debe seguir funcionando el flujo con búsqueda.
  - `tests/e2e/seguridad.spec.ts`: en "ninguna respuesta para el vendedor contiene costos ni ganancias", cambian "Tarjeta" y "Cobrar"; además, la revisión de red debe confirmar que al vendedor el documento de los clientes solo le llega enmascarado (por ejemplo "DNI ••••0001"), nunca completo.
  - `tests/e2e/resumen.spec.ts`: "el dueño ve indicadores y ganancia" usa `metodo-yape` y `metodo-plin`, que pasan a ser `metodo-billetera`.
- **Pruebas que afecta "Productos agotados":**
  - `tests/e2e/caja.spec.ts`, "stock insuficiente por kg…": hoy pone 0,500 kg con un stock de 0,480 para provocar el rechazo. Con el tope, la cantidad quedaría en 0,480 y el cobro pasaría. Debe rehacerse: armar el carrito con 0,500 kg cuando el stock es 0,500 y bajar el stock desde la sesión del dueño antes de confirmar.
  - `tests/e2e/caja-escaneo.spec.ts`, "Tres columnas en celular": espera exactamente 6 frecuentes. Si varios de los más vendidos en los datos de ejemplo quedan sin stock, puede haber menos.
  - Las E2E que usan el primer frecuente (`caja-frecuentes-pago.spec.ts`, `caja-hoja-cobro.spec.ts` y `caja-escaneo.spec.ts`) no se rompen, pero ahora siempre toman un producto con stock.
  - `tests/unit/frecuentes.test.ts`: los productos de prueba tienen stock, así que no cambia; se agrega el escenario del agotado.
- **Documentación:** `CLAUDE.md` debe actualizar los nombres accesibles de los que dependen las E2E, como "Confirmar cobro" y "Yape / Plin".
