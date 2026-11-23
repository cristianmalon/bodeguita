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
Cada venta MUST tener exactamente un método de pago entre: Efectivo, Yape, Plin y Tarjeta. No se puede cobrar sin elegir uno. La opción elegida MUST identificarse como marcada para las tecnologías de asistencia y verse distinta de las demás no solo por el color (relleno y marca ✓).

#### Scenario: Cobrar sin método de pago
- **DADO** (GIVEN) un carrito con productos
- **CUANDO** (WHEN) el vendedor pulsa Cobrar sin elegir método de pago
- **ENTONCES** (THEN) el sistema no registra la venta y pide "Elige un método de pago"

#### Scenario: Método inexistente
- **DADO** (GIVEN) un carrito con productos
- **CUANDO** (WHEN) la petición de cobro trae un método que no está en la lista
- **ENTONCES** (THEN) el servidor rechaza la venta

#### Scenario: Método elegido visible y accesible
- **DADO** (GIVEN) la caja con los cuatro métodos de pago sin elegir
- **CUANDO** (WHEN) el vendedor elige Yape
- **ENTONCES** (THEN) Yape se anuncia como opción marcada a los lectores de pantalla y se muestra rellena con una marca ✓
- **Y** (AND) los otros tres métodos se anuncian como no marcados y sin relleno

### Requirement: Productos frecuentes en la caja
La caja MUST mostrar accesos rápidos a hasta 6 productos activos: los vendidos en más ventas durante los últimos 7 días calendario de Lima (incluido hoy), con desempate por nombre. Cada acceso muestra nombre y precio, nunca el costo, y agrega el producto al carrito igual que "Agregar". Si no hubo ventas en esos 7 días, la sección no se muestra.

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

### Requirement: Cobro atómico
Al cobrar, el sistema MUST registrar la venta, sus líneas (con nombre, precio unitario y costo unitario vigentes en ese momento), el descuento de stock y los movimientos de stock en una sola operación: se aplican todos o ninguno.

#### Scenario: Cobro correcto
- **DADO** (GIVEN) un producto con stock 10 y un carrito con 3 unidades de ese producto, pagado con Yape
- **CUANDO** (WHEN) el vendedor pulsa Cobrar
- **ENTONCES** (THEN) se registra una venta con el vendedor, la fecha y hora y el método Yape
- **Y** (AND) el stock queda en 7, el carrito se vacía y se muestra "Venta registrada: S/ <total>"

#### Scenario: Falla a mitad de la operación
- **DADO** (GIVEN) un carrito con dos productos
- **CUANDO** (WHEN) el registro de la segunda línea falla por cualquier motivo
- **ENTONCES** (THEN) no queda ninguna venta, línea ni descuento de stock registrados

#### Scenario: Carrito vacío
- **DADO** (GIVEN) un carrito vacío
- **CUANDO** (WHEN) se intenta cobrar
- **ENTONCES** (THEN) el sistema no registra ninguna venta

### Requirement: Stock insuficiente bloquea la venta
Si alguna línea pide más cantidad que el stock disponible, el sistema MUST rechazar la venta completa sin registrar nada. Muestra "No hay stock suficiente de X: quedan N" y conserva el carrito. Aplica igual a productos por unidad y por kg, sin tolerancia.

#### Scenario: Producto por unidad sin stock suficiente
- **DADO** (GIVEN) "Gaseosa Inventada 500 ml" con stock 2
- **CUANDO** (WHEN) se cobra un carrito con 3 unidades
- **ENTONCES** (THEN) el sistema muestra "No hay stock suficiente de Gaseosa Inventada 500 ml: quedan 2"
- **Y** (AND) no registra la venta y el carrito se mantiene

#### Scenario: Producto por kg que supera el stock por gramos
- **DADO** (GIVEN) "Pollo Inventado" por kg con stock 0,480 kg
- **CUANDO** (WHEN) se cobra un carrito con 0,500 kg
- **ENTONCES** (THEN) el sistema muestra "No hay stock suficiente de Pollo Inventado: quedan 0,480 kg" y no registra la venta

#### Scenario: Reintento tras el ajuste del dueño
- **DADO** (GIVEN) una venta rechazada por stock insuficiente de un producto por kg y el carrito conservado
- **CUANDO** (WHEN) el dueño ajusta el stock con motivo y se vuelve a pulsar Cobrar con el mismo carrito
- **ENTONCES** (THEN) la venta se registra una sola vez

#### Scenario: Mismo producto en varias líneas
- **DADO** (GIVEN) un producto con stock 3
- **CUANDO** (WHEN) la petición de cobro trae ese producto en dos líneas de 2 unidades cada una
- **ENTONCES** (THEN) el servidor suma 4 unidades y rechaza la venta por stock insuficiente

### Requirement: Un cobro registra una sola venta
El sistema MUST registrar como máximo una venta por carrito, aunque el cobro llegue varias veces (doble clic, reintento de red o recarga). Las peticiones repetidas reciben la misma venta ya registrada, sin descontar stock otra vez.

#### Scenario: Doble clic en Cobrar
- **DADO** (GIVEN) un carrito con productos y un método de pago elegido
- **CUANDO** (WHEN) el vendedor hace doble clic en Cobrar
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
- **CUANDO** (WHEN) llega un cobro con el mismo identificador de carrito pero otros productos, cantidades, método de pago o usuario
- **ENTONCES** (THEN) el servidor lo rechaza y no crea ni modifica ninguna venta
