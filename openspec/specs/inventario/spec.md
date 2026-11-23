# inventario Specification

## Purpose

Lleva el stock de cada producto, permite que el dueño lo corrija con un motivo y deja registro de cada movimiento (quién, cuándo y cuánto). También señala los productos con stock bajo.

## Requirements

### Requirement: Stock nunca negativo
El stock de un producto MUST NOT quedar por debajo de cero por ninguna operación: venta, ajuste ni operaciones simultáneas.

#### Scenario: Dos ventas simultáneas del último producto
- **DADO** (GIVEN) un producto con stock 1
- **CUANDO** (WHEN) dos sesiones distintas cobran a la vez una venta de 1 unidad de ese producto
- **ENTONCES** (THEN) solo una venta se registra
- **Y** (AND) la otra recibe "No hay stock suficiente de <producto>: quedan 0" y el stock final es 0

#### Scenario: Ajuste que dejaría stock negativo
- **DADO** (GIVEN) un producto por kg con stock 2,000 kg
- **CUANDO** (WHEN) el dueño registra un ajuste de −2,500 kg
- **ENTONCES** (THEN) el sistema rechaza el ajuste con "El ajuste dejaría el stock en negativo: quedan 2,000 kg" y el stock no cambia

### Requirement: Ajuste de stock con motivo
El sistema MUST permitir que solo el dueño ajuste el stock de un producto, indicando una cantidad positiva (entrada) o negativa (salida) y un motivo obligatorio. Cada ajuste guarda el usuario que lo hizo y la fecha y hora (en UTC).

#### Scenario: Ajuste por diferencia de balanza
- **DADO** (GIVEN) un usuario con sesión de dueño y el producto "Pollo Inventado" por kg con stock 0,480 kg
- **CUANDO** (WHEN) registra un ajuste de +0,020 kg con el motivo "Diferencia de balanza"
- **ENTONCES** (THEN) el stock pasa a 0,500 kg
- **Y** (AND) el historial del producto muestra el ajuste con el motivo, el nombre del dueño y la fecha y hora en hora de Lima

#### Scenario: Ajuste sin motivo
- **DADO** (GIVEN) un usuario con sesión de dueño
- **CUANDO** (WHEN) intenta registrar un ajuste sin motivo o con cantidad cero
- **ENTONCES** (THEN) el sistema no lo registra y muestra qué falta

#### Scenario: Vendedor intenta ajustar
- **DADO** (GIVEN) un usuario con sesión de vendedor
- **CUANDO** (WHEN) envía una petición de ajuste de stock al servidor
- **ENTONCES** (THEN) el sistema la rechaza con "No tienes permiso para esta acción" y el stock no cambia

### Requirement: Historial de movimientos
El sistema MUST registrar cada cambio de stock como un movimiento con tipo (stock inicial, venta o ajuste), cantidad con signo, motivo si corresponde, usuario y fecha y hora. El stock actual MUST coincidir siempre con la suma de los movimientos del producto.

#### Scenario: Venta genera movimiento
- **DADO** (GIVEN) un producto con stock 10
- **CUANDO** (WHEN) se cobra una venta de 3 unidades
- **ENTONCES** (THEN) el historial del producto muestra un movimiento "Venta" de −3 asociado a esa venta
- **Y** (AND) el stock es 7

#### Scenario: Historial visible solo para el dueño
- **DADO** (GIVEN) un usuario con sesión de dueño en la pantalla de productos
- **CUANDO** (WHEN) abre el historial de un producto
- **ENTONCES** (THEN) ve los movimientos del más reciente al más antiguo, con tipo, cantidad, motivo, usuario y fecha y hora de Lima

### Requirement: Stock bajo
Cada producto MUST tener un stock mínimo configurable. Un producto activo tiene stock bajo cuando su stock es menor o igual a su stock mínimo, y así se marca en la lista de productos. La marca MUST incluir el texto "Stock bajo" y un ícono de aviso, no solo un color.

#### Scenario: Producto en el mínimo
- **DADO** (GIVEN) un producto con stock mínimo 5 y stock 5
- **CUANDO** (WHEN) el dueño abre la lista de productos
- **ENTONCES** (THEN) la fila del producto aparece resaltada con una etiqueta que dice "Stock bajo" y un ícono de aviso

#### Scenario: Producto sobre el mínimo
- **DADO** (GIVEN) un producto con stock mínimo 5 y stock 6
- **CUANDO** (WHEN) el dueño abre la lista de productos
- **ENTONCES** (THEN) el producto no aparece resaltado

#### Scenario: Filtrar stock bajo
- **DADO** (GIVEN) una lista con productos con y sin stock bajo
- **CUANDO** (WHEN) el dueño activa el filtro "Solo stock bajo"
- **ENTONCES** (THEN) la lista muestra solo los productos con stock bajo
