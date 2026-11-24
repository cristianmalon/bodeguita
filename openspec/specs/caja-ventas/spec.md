# caja-ventas Specification

## Purpose

Permite registrar ventas desde la caja: armar un carrito, ver el total que calcula el servidor, elegir el método de pago y cobrar. El cobro registra la venta y descuenta el stock en una sola operación, sin duplicados ni ventas sin stock.

## Requirements

### Requirement: Carrito de venta
El sistema MUST permitir que el vendedor y el dueño agreguen productos encontrados al carrito, cambien su cantidad y los quiten. Si se agrega un producto que ya está en el carrito, se suma a su línea existente.

#### Scenario: Agregar y modificar
- **DADO** (GIVEN) un carrito con una línea de "Pan Inventado"
- **CUANDO** (WHEN) el vendedor agrega dos veces "Gaseosa Inventada 500 ml" y quita el pan
- **ENTONCES** (THEN) el carrito muestra una sola línea, la de la gaseosa, con cantidad 2

#### Scenario: Producto por kg
- **DADO** (GIVEN) un carrito vacío y "Pollo Inventado" por kg a S/ 11,90 el kg
- **CUANDO** (WHEN) el vendedor agrega 0,750 kg
- **ENTONCES** (THEN) la línea muestra 0,750 kg y un subtotal de S/ 8,93

### Requirement: Total calculado por el servidor
El servidor MUST calcular el subtotal de cada línea con el precio vigente del producto: precio por cantidad, redondeado al céntimo más cercano y con la mitad hacia arriba. El total es la suma de los subtotales. Ignora cualquier precio, subtotal o total enviado por el cliente.

#### Scenario: Redondeo por línea
- **DADO** (GIVEN) un producto por kg a S/ 11,90 el kg
- **CUANDO** (WHEN) se cobra una línea de 0,750 kg
- **ENTONCES** (THEN) el subtotal guardado es S/ 8,93 (8,925 redondeado hacia arriba)

#### Scenario: Total como suma de líneas
- **DADO** (GIVEN) un carrito con una línea de S/ 8,93 y otra de S/ 2,50
- **CUANDO** (WHEN) se cobra
- **ENTONCES** (THEN) el total de la venta es S/ 11,43

#### Scenario: Cliente envía un precio alterado
- **DADO** (GIVEN) un producto con precio S/ 4,20
- **CUANDO** (WHEN) la petición de cobro incluye un precio de S/ 0,10 para ese producto
- **ENTONCES** (THEN) el servidor ignora ese valor y registra la venta a S/ 4,20

### Requirement: Método de pago
Cada venta MUST tener exactamente un método de pago entre: Efectivo, "Yape / Plin" (que se guarda como billetera digital) y Tarjeta. La hoja de cobro los muestra en una sola fila, con Efectivo marcado por defecto. La opción elegida MUST identificarse como marcada para las tecnologías de asistencia y verse distinta de las demás no solo por el color (relleno y marca ✓).

#### Scenario: Efectivo por defecto
- **DADO** (GIVEN) un carrito con productos
- **CUANDO** (WHEN) el vendedor abre la hoja de cobro
- **ENTONCES** (THEN) los tres métodos aparecen en una sola fila y Efectivo está marcado

#### Scenario: Cobrar sin método de pago
- **DADO** (GIVEN) un carrito con productos
- **CUANDO** (WHEN) llega al servidor una petición de cobro sin método de pago
- **ENTONCES** (THEN) el sistema no registra la venta y responde "Elige un método de pago"

#### Scenario: Yape / Plin se guarda como billetera digital
- **DADO** (GIVEN) la hoja de cobro abierta con un carrito válido
- **CUANDO** (WHEN) el vendedor elige "Yape / Plin" y confirma el cobro
- **ENTONCES** (THEN) la venta queda registrada con el método billetera digital

#### Scenario: Método inexistente
- **DADO** (GIVEN) un carrito con productos
- **CUANDO** (WHEN) la petición de cobro trae un método que no está en la lista (por ejemplo "yape", "plin" o ninguno)
- **ENTONCES** (THEN) el servidor rechaza la venta

#### Scenario: Método elegido visible y accesible
- **DADO** (GIVEN) la hoja de cobro con Efectivo marcado por defecto
- **CUANDO** (WHEN) el vendedor elige "Yape / Plin"
- **ENTONCES** (THEN) "Yape / Plin" se anuncia como opción marcada a los lectores de pantalla y se muestra rellena con una marca ✓
- **Y** (AND) Efectivo y Tarjeta se anuncian como no marcados y sin relleno

### Requirement: Productos frecuentes en la caja
La caja MUST mostrar accesos rápidos a hasta 6 productos activos con stock mayor que cero: los vendidos en más ventas durante los últimos 7 días calendario de Lima (incluido hoy), con desempate por nombre, en 3 columnas. Cada acceso muestra nombre y precio, nunca el costo, y agrega el producto al carrito igual que "Agregar". Si no hubo ventas en esos 7 días, la sección no se muestra. Mientras el buscador tiene texto, la sección se oculta.

#### Scenario: Orden por número de ventas
- **DADO** (GIVEN) un producto vendido en 3 ventas y otro vendido en 2 ventas durante los últimos 7 días
- **CUANDO** (WHEN) el vendedor abre la caja
- **ENTONCES** (THEN) la sección "Frecuentes" muestra primero el producto con 3 ventas

#### Scenario: Ventana de 7 días en hora de Lima
- **DADO** (GIVEN) hoy es 23 de noviembre en Lima, una venta a las 00:00 del 17 de noviembre en Lima y otra a las 23:59 del 16 de noviembre en Lima
- **CUANDO** (WHEN) se calculan los frecuentes
- **ENTONCES** (THEN) cuenta la venta del 17 de noviembre y no la del 16

#### Scenario: Sin ventas recientes
- **DADO** (GIVEN) que no hubo ventas en los últimos 7 días de Lima
- **CUANDO** (WHEN) el vendedor abre la caja
- **ENTONCES** (THEN) la sección "Frecuentes" no se muestra

#### Scenario: Agregar desde frecuentes
- **DADO** (GIVEN) "Gaseosa Inventada 500 ml" entre los frecuentes y un carrito vacío
- **CUANDO** (WHEN) el vendedor pulsa su acceso rápido
- **ENTONCES** (THEN) el carrito muestra una línea de "Gaseosa Inventada 500 ml" con cantidad 1, igual que al pulsar "Agregar"

#### Scenario: Productos desactivados y costo
- **DADO** (GIVEN) un producto muy vendido que luego se desactivó
- **CUANDO** (WHEN) se calculan los frecuentes para una sesión de vendedor
- **ENTONCES** (THEN) ese producto no aparece y ninguno de los frecuentes incluye su costo

#### Scenario: Producto agotado no aparece en frecuentes
- **DADO** (GIVEN) "Gaseosa Inventada 500 ml", el producto vendido en más ventas de los últimos 7 días, con stock 0
- **CUANDO** (WHEN) el vendedor abre la caja
- **ENTONCES** (THEN) "Gaseosa Inventada 500 ml" no aparece entre los frecuentes y su lugar lo ocupa el siguiente producto con stock

#### Scenario: Se ocultan al buscar
- **DADO** (GIVEN) la caja con la sección "Frecuentes" visible
- **CUANDO** (WHEN) el vendedor escribe "arroz" en el buscador
- **ENTONCES** (THEN) la sección "Frecuentes" deja de mostrarse
- **Y** (AND) al borrar todo el texto del buscador vuelve a mostrarse

#### Scenario: Tres columnas
- **DADO** (GIVEN) 6 productos frecuentes
- **CUANDO** (WHEN) el vendedor abre la caja en un celular o en una computadora
- **ENTONCES** (THEN) los accesos se muestran en 3 columnas (2 filas de 3)

### Requirement: Cobro atómico
Al confirmar el cobro, el sistema MUST registrar la venta (con método, cliente y comprobante), sus líneas (con nombre, precio unitario y costo unitario vigentes en ese momento), el descuento de stock y los movimientos de stock en una sola operación: se aplican todos o ninguno.

#### Scenario: Cobro correcto
- **DADO** (GIVEN) un producto con stock 10 y un carrito con 3 unidades de ese producto
- **CUANDO** (WHEN) el vendedor pulsa "Cobrar", elige "Yape / Plin" en la hoja de cobro y pulsa "Confirmar cobro"
- **ENTONCES** (THEN) se registra una venta con el vendedor, la fecha y hora, el método billetera digital, el cliente "Cliente varios" y el comprobante Boleta
- **Y** (AND) el stock queda en 7, la hoja se cierra, el carrito se vacía y se muestra "Venta registrada: S/ <total>"

#### Scenario: Falla a mitad de la operación
- **DADO** (GIVEN) un carrito con dos productos
- **CUANDO** (WHEN) el registro de la segunda línea falla por cualquier motivo
- **ENTONCES** (THEN) no queda ninguna venta, línea ni descuento de stock registrados

#### Scenario: Carrito vacío
- **DADO** (GIVEN) un carrito vacío
- **CUANDO** (WHEN) se intenta cobrar
- **ENTONCES** (THEN) el botón "Cobrar" está deshabilitado y el servidor rechaza cualquier petición de cobro sin líneas sin registrar ninguna venta

### Requirement: Stock insuficiente bloquea la venta
Si alguna línea pide más cantidad que el stock disponible, el sistema MUST rechazar la venta completa sin registrar nada. Muestra "No hay stock suficiente de X: quedan N" en la hoja de cobro y conserva el carrito y lo elegido en la hoja. Aplica igual a productos por unidad y por kg, sin tolerancia, también cuando el stock bajó después de armar el carrito.

#### Scenario: Producto por unidad sin stock suficiente
- **DADO** (GIVEN) "Gaseosa Inventada 500 ml" con stock 2
- **CUANDO** (WHEN) se confirma el cobro de un carrito con 3 unidades
- **ENTONCES** (THEN) el sistema muestra "No hay stock suficiente de Gaseosa Inventada 500 ml: quedan 2"
- **Y** (AND) no registra la venta y el carrito se mantiene

#### Scenario: Producto por kg que supera el stock por gramos
- **DADO** (GIVEN) "Pollo Inventado" por kg con stock 0,480 kg
- **CUANDO** (WHEN) se confirma el cobro de un carrito con 0,500 kg
- **ENTONCES** (THEN) el sistema muestra "No hay stock suficiente de Pollo Inventado: quedan 0,480 kg" y no registra la venta

#### Scenario: Stock bajó después de armar el carrito
- **DADO** (GIVEN) un carrito con 0,500 kg de "Pollo Inventado", armado cuando su stock era 0,500 kg
- **CUANDO** (WHEN) desde otra sesión el dueño ajusta el stock en −0,020 kg y luego el vendedor confirma el cobro
- **ENTONCES** (THEN) el sistema muestra "No hay stock suficiente de Pollo Inventado: quedan 0,480 kg", no registra la venta y conserva el carrito

#### Scenario: Reintento tras el ajuste del dueño
- **DADO** (GIVEN) una venta rechazada por stock insuficiente de un producto por kg y el carrito conservado
- **CUANDO** (WHEN) el dueño ajusta el stock con motivo y se vuelve a pulsar "Confirmar cobro" con el mismo carrito, cliente, comprobante y método
- **ENTONCES** (THEN) la venta se registra una sola vez

#### Scenario: Mismo producto en varias líneas
- **DADO** (GIVEN) un producto con stock 3
- **CUANDO** (WHEN) la petición de cobro trae ese producto en dos líneas de 2 unidades cada una
- **ENTONCES** (THEN) el servidor suma 4 unidades y rechaza la venta por stock insuficiente

### Requirement: Un cobro registra una sola venta
El sistema MUST registrar como máximo una venta por carrito, aunque el cobro llegue varias veces (doble clic en "Confirmar cobro", reintento de red o recarga). Las peticiones repetidas reciben la misma venta ya registrada, sin descontar stock otra vez. La huella del cobro incluye productos, cantidades, método de pago, cliente, tipo de comprobante y usuario.

#### Scenario: Doble clic en Cobrar
- **DADO** (GIVEN) un carrito con productos
- **CUANDO** (WHEN) el vendedor hace doble clic en "Cobrar" en la barra inferior
- **ENTONCES** (THEN) se abre una sola hoja de cobro y no se registra ninguna venta hasta pulsar "Confirmar cobro"

#### Scenario: Doble clic en Confirmar cobro
- **DADO** (GIVEN) la hoja de cobro abierta con un carrito válido
- **CUANDO** (WHEN) el vendedor hace doble clic en "Confirmar cobro"
- **ENTONCES** (THEN) se registra una sola venta, el stock se descuenta una sola vez y el botón queda deshabilitado mientras se procesa

#### Scenario: Reintento tras respuesta perdida
- **DADO** (GIVEN) un cobro que el servidor registró pero cuya respuesta no llegó al navegador
- **CUANDO** (WHEN) el navegador reenvía el mismo cobro
- **ENTONCES** (THEN) el servidor responde con la venta ya registrada y no crea otra

#### Scenario: Venta siguiente
- **DADO** (GIVEN) una venta recién registrada
- **CUANDO** (WHEN) el vendedor arma un carrito nuevo idéntico para otro cliente y cobra
- **ENTONCES** (THEN) se registra una segunda venta distinta

#### Scenario: Reutilización de la clave con otro contenido
- **DADO** (GIVEN) una venta registrada para un carrito
- **CUANDO** (WHEN) llega un cobro con el mismo identificador de carrito pero otros productos, cantidades, método de pago, cliente, tipo de comprobante o usuario
- **ENTONCES** (THEN) el servidor lo rechaza y no crea ni modifica ninguna venta

### Requirement: Hoja de cobro
La caja MUST mostrar siempre una barra inferior con solo el total del carrito y un botón "Cobrar"; con el carrito vacío muestra S/ 0,00 y "Cobrar" deshabilitado. "Cobrar" abre una hoja de cobro con cliente, comprobante y método de pago, el total y el botón "Confirmar cobro", que es el único que registra la venta. Cerrar la hoja no registra nada y conserva lo elegido.

#### Scenario: Barra inferior
- **DADO** (GIVEN) un carrito con productos por S/ 8,93
- **CUANDO** (WHEN) el vendedor mira la caja en un celular o en una computadora
- **ENTONCES** (THEN) la barra inferior muestra "S/ 8,93" y el botón "Cobrar", y no muestra "Ir al carrito"

#### Scenario: Barra con el carrito vacío
- **DADO** (GIVEN) un carrito vacío
- **CUANDO** (WHEN) el vendedor abre la caja
- **ENTONCES** (THEN) la barra inferior se muestra con "S/ 0,00" y el botón "Cobrar" deshabilitado

#### Scenario: Escanear con la hoja de cobro abierta
- **DADO** (GIVEN) la hoja de cobro abierta y "Gaseosa Inventada 500 ml" con código "2000000000015"
- **CUANDO** (WHEN) el vendedor escanea "2000000000015"
- **ENTONCES** (THEN) el escaneo se ignora: el carrito no cambia y no se registra ninguna venta

#### Scenario: Abrir y cerrar la hoja sin cobrar
- **DADO** (GIVEN) un carrito con productos
- **CUANDO** (WHEN) el vendedor pulsa "Cobrar", elige Tarjeta y cierra la hoja sin confirmar
- **ENTONCES** (THEN) no se registra ninguna venta y el carrito se mantiene
- **Y** (AND) al volver a abrir la hoja, Tarjeta sigue elegida

### Requirement: Comprobante y cliente de la venta
Cada venta MUST tener un tipo de comprobante, Boleta (por defecto) o Factura, y un cliente ("Cliente varios" por defecto). La Factura exige un cliente con RUC; el servidor lo valida. La venta guarda una copia del nombre y el documento del cliente y del tipo de comprobante en ese momento. El comprobante es interno: no tiene numeración oficial ni validez tributaria.

#### Scenario: Boleta por defecto
- **DADO** (GIVEN) un carrito con productos
- **CUANDO** (WHEN) el vendedor abre la hoja de cobro
- **ENTONCES** (THEN) el comprobante elegido es Boleta y el cliente es "Cliente varios"

#### Scenario: Factura sin RUC
- **DADO** (GIVEN) la hoja de cobro con el cliente "Rosa Inventada" (DNI "00000001")
- **CUANDO** (WHEN) el vendedor elige Factura y pulsa "Confirmar cobro"
- **ENTONCES** (THEN) la venta no se registra y se muestra "La factura requiere un cliente con RUC"

#### Scenario: Factura y luego un cliente sin RUC
- **DADO** (GIVEN) la hoja de cobro con Factura elegida y el cliente "Bodega Inventada SAC" (RUC "20000000001")
- **CUANDO** (WHEN) el vendedor cambia el cliente a "Rosa Inventada" (DNI "00000001")
- **ENTONCES** (THEN) la hoja avisa "La factura requiere un cliente con RUC"
- **Y** (AND) al pulsar "Confirmar cobro" la venta no se registra

#### Scenario: Factura con RUC
- **DADO** (GIVEN) la hoja de cobro con el cliente "Bodega Inventada SAC" (RUC "20000000001")
- **CUANDO** (WHEN) el vendedor elige Factura y confirma el cobro
- **ENTONCES** (THEN) la venta queda registrada como Factura con la copia "Bodega Inventada SAC" y "20000000001"

#### Scenario: Factura enviada directamente al servidor
- **DADO** (GIVEN) una petición de cobro con comprobante Factura y el cliente "Cliente varios"
- **CUANDO** (WHEN) llega al servidor sin pasar por la interfaz
- **ENTONCES** (THEN) el servidor la rechaza con "La factura requiere un cliente con RUC" y no registra nada

#### Scenario: Cliente inexistente
- **DADO** (GIVEN) una petición de cobro con un cliente que no existe
- **CUANDO** (WHEN) llega al servidor
- **ENTONCES** (THEN) el servidor la rechaza y no registra nada

### Requirement: Agregar productos por código de barras
El campo de búsqueda de la caja MUST conservar el foco después de agregar un producto. Si su texto es un código de 8 a 14 dígitos y se pulsa Enter, el sistema busca un producto activo con ese código exacto y lo agrega al carrito como "Agregar". Si es por kg, pide los kilos primero. Luego el campo queda vacío y con el foco.

#### Scenario: Código de producto por unidad
- **DADO** (GIVEN) "Gaseosa Inventada 500 ml" con código "2000000000015" y un carrito vacío
- **CUANDO** (WHEN) el vendedor escanea "2000000000015" (el lector escribe el código y pulsa Enter)
- **ENTONCES** (THEN) el carrito muestra una línea de "Gaseosa Inventada 500 ml" con cantidad 1
- **Y** (AND) el buscador queda vacío y con el foco

#### Scenario: Escanear dos veces el mismo producto
- **DADO** (GIVEN) una línea de "Gaseosa Inventada 500 ml" con cantidad 1
- **CUANDO** (WHEN) el vendedor vuelve a escanear su código
- **ENTONCES** (THEN) la misma línea pasa a cantidad 2

#### Scenario: Código de producto por kg
- **DADO** (GIVEN) "Pollo Inventado" por kg con código "2000000000022"
- **CUANDO** (WHEN) el vendedor escanea ese código
- **ENTONCES** (THEN) la caja pide "Kilos de Pollo Inventado" sin agregar todavía la línea
- **Y** (AND) al escribir "0,750" y confirmar, el carrito muestra 0,750 kg de "Pollo Inventado" y el foco vuelve al buscador

#### Scenario: Código no registrado visto por el vendedor
- **DADO** (GIVEN) un usuario con sesión de vendedor
- **CUANDO** (WHEN) escanea "2009999999999", que no pertenece a ningún producto
- **ENTONCES** (THEN) ve "El código 2009999999999 no está registrado. Avisa al dueño para que lo registre" y el carrito no cambia

#### Scenario: Código no registrado visto por el dueño
- **DADO** (GIVEN) un usuario con sesión de dueño
- **CUANDO** (WHEN) escanea "2009999999999", que no pertenece a ningún producto
- **ENTONCES** (THEN) ve el mismo mensaje y además el botón "Registrar producto con este código"
- **Y** (AND) al pulsarlo se abre el formulario de nuevo producto con el código "2009999999999" ya escrito

#### Scenario: Código de un producto inactivo
- **DADO** (GIVEN) un producto desactivado con código "2000000000039"
- **CUANDO** (WHEN) el vendedor lo escanea
- **ENTONCES** (THEN) ve "El producto con código 2000000000039 no está disponible" y el carrito no cambia

#### Scenario: Texto que no es código
- **DADO** (GIVEN) el buscador con el texto "arroz"
- **CUANDO** (WHEN) el vendedor pulsa Enter
- **ENTONCES** (THEN) no se agrega nada y se siguen mostrando los resultados de búsqueda

### Requirement: Kilos al escanear un producto por kg
El panel "Kilos de X" MUST aceptar cantidades mayores que cero y con hasta 3 decimales. Si el producto ya está en el carrito, los kilos se suman a su línea. Cancelar el panel no agrega nada. Con el panel abierto, un Enter con un código válido cancela el panel y procesa el código nuevo. Al cerrarse el panel, el foco vuelve al buscador.

#### Scenario: Suma a la línea existente
- **DADO** (GIVEN) una línea de 0,500 kg de "Pollo Inventado" (código "2000000000022")
- **CUANDO** (WHEN) el vendedor escanea ese código y escribe "0,250"
- **ENTONCES** (THEN) la misma línea pasa a 0,750 kg

#### Scenario: Cancelar el panel de kilos
- **DADO** (GIVEN) el panel "Kilos de Pollo Inventado" abierto tras un escaneo
- **CUANDO** (WHEN) el vendedor pulsa "Cancelar"
- **ENTONCES** (THEN) el carrito no cambia y el foco vuelve al buscador

#### Scenario: Kilos inválidos
- **DADO** (GIVEN) el panel "Kilos de Pollo Inventado" abierto
- **CUANDO** (WHEN) el vendedor escribe "0" o "0,2505" y confirma
- **ENTONCES** (THEN) no se agrega la línea, el panel sigue abierto y se muestra el error de cantidad correspondiente

#### Scenario: Nuevo código con el panel abierto
- **DADO** (GIVEN) el panel "Kilos de Pollo Inventado" abierto y "Gaseosa Inventada 500 ml" con código "2000000000015"
- **CUANDO** (WHEN) el lector escribe "2000000000015" y Enter
- **ENTONCES** (THEN) el panel de kilos se cancela sin agregar pollo y el carrito suma 1 "Gaseosa Inventada 500 ml"

### Requirement: Productos agotados
La caja MUST impedir agregar productos sin stock o cantidades mayores que el stock disponible. En los resultados de búsqueda, un producto con stock 0 muestra la etiqueta "Agotado" y su botón "Agregar" queda deshabilitado, con ese motivo visible. Escanear su código muestra "X está agotado" y no lo agrega. Si la cantidad de una línea superaría el stock (al escribirla, al volver a agregar el producto o al sumar kilos), queda en el máximo y se avisa "Solo quedan N".

#### Scenario: Producto agotado en la búsqueda
- **DADO** (GIVEN) "Atún Inventado 170 g" con stock 0
- **CUANDO** (WHEN) el vendedor busca "atun"
- **ENTONCES** (THEN) el resultado muestra la etiqueta "Agotado"
- **Y** (AND) su botón "Agregar" está deshabilitado y el motivo "Agotado" queda asociado al botón para las tecnologías de asistencia

#### Scenario: Escanear un producto agotado
- **DADO** (GIVEN) "Gaseosa Inventada 500 ml" con código "2000000000015" y stock 0
- **CUANDO** (WHEN) el vendedor escanea "2000000000015"
- **ENTONCES** (THEN) ve "Gaseosa Inventada 500 ml está agotado", el carrito no cambia y el buscador queda vacío y con el foco

#### Scenario: Cantidad mayor que el stock en un producto por unidad
- **DADO** (GIVEN) una línea de "Gaseosa Inventada 500 ml" con stock 5
- **CUANDO** (WHEN) el vendedor escribe la cantidad 8
- **ENTONCES** (THEN) la cantidad queda en 5 y se avisa "Solo quedan 5"

#### Scenario: Volver a agregar un producto en el máximo
- **DADO** (GIVEN) una línea de "Gaseosa Inventada 500 ml" con cantidad 5 y stock 5
- **CUANDO** (WHEN) el vendedor pulsa "Agregar" en el resultado o escanea su código
- **ENTONCES** (THEN) la cantidad sigue en 5 y se avisa "Solo quedan 5"

#### Scenario: Cantidad mayor que el stock en un producto por kg
- **DADO** (GIVEN) una línea de "Pollo Inventado" con stock 0,480 kg
- **CUANDO** (WHEN) el vendedor escribe la cantidad 0,500
- **ENTONCES** (THEN) la cantidad queda en 0,480 y se avisa "Solo quedan 0,480 kg"

#### Scenario: Kilos sumados que superan el stock
- **DADO** (GIVEN) una línea de 0,400 kg de "Pollo Inventado" con stock 0,480 kg
- **CUANDO** (WHEN) el vendedor escanea su código y escribe "0,250" en el panel de kilos
- **ENTONCES** (THEN) la línea queda en 0,480 kg y se avisa "Solo quedan 0,480 kg"
