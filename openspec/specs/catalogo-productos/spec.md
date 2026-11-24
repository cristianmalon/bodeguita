# catalogo-productos Specification

## Purpose

Mantiene el catálogo de productos de la tienda: nombre, unidad de medida, precio de venta, costo y stock mínimo. Solo el dueño lo administra; el vendedor solo lo consulta desde la caja.

## Requirements

### Requirement: Unidad de medida del producto
Cada producto MUST tener una unidad de medida: "unidad" o "kg". Los productos por unidad solo aceptan cantidades enteras. Los productos por kg aceptan cantidades con hasta 3 decimales (gramos).

#### Scenario: Cantidad decimal en producto por unidad
- **DADO** (GIVEN) el producto "Gaseosa Inventada 500 ml" medido por unidad
- **CUANDO** (WHEN) se intenta registrar una cantidad de 1,5
- **ENTONCES** (THEN) el sistema rechaza la cantidad con "Este producto se vende por unidades enteras"

#### Scenario: Cantidad con más de 3 decimales en producto por kg
- **DADO** (GIVEN) el producto "Arroz Inventado" medido por kg
- **CUANDO** (WHEN) se intenta registrar una cantidad de 0,2505 kg
- **ENTONCES** (THEN) el sistema rechaza la cantidad con "Usa como máximo 3 decimales (gramos)" y no la redondea

### Requirement: Crear producto
El sistema MUST permitir que el dueño cree un producto con nombre único entre los productos activos, unidad de medida, precio de venta, costo, stock mínimo y stock inicial. Los montos se ingresan en soles y se guardan como céntimos enteros.

#### Scenario: Alta correcta
- **DADO** (GIVEN) un usuario con sesión de dueño
- **CUANDO** (WHEN) crea "Azúcar Inventada" por kg con precio S/ 4,20, costo S/ 3,50, stock mínimo 5 kg y stock inicial 20 kg
- **ENTONCES** (THEN) el producto aparece en la lista con precio S/ 4,20 y stock 20,000 kg
- **Y** (AND) queda registrado un movimiento de stock "Stock inicial" de +20,000 kg con el dueño como autor y la fecha y hora

#### Scenario: Datos inválidos
- **DADO** (GIVEN) un usuario con sesión de dueño
- **CUANDO** (WHEN) intenta crear un producto con precio negativo, sin nombre o con un nombre ya usado por otro producto activo
- **ENTONCES** (THEN) el sistema no lo crea y muestra qué campo corregir

#### Scenario: Monto con más de dos decimales
- **DADO** (GIVEN) un usuario con sesión de dueño
- **CUANDO** (WHEN) ingresa un precio de 4,255
- **ENTONCES** (THEN) el sistema lo rechaza con "Ingresa el monto con hasta 2 decimales"

### Requirement: Editar producto
El sistema MUST permitir que el dueño edite el nombre, el precio, el costo, el stock mínimo y si el producto está activo. El stock no se edita desde aquí, solo con un ajuste. La unidad de medida MUST NOT cambiar si el producto ya tiene ventas o ajustes.

#### Scenario: Cambio de precio
- **DADO** (GIVEN) un producto con precio S/ 4,20 y una venta anterior registrada a ese precio
- **CUANDO** (WHEN) el dueño cambia el precio a S/ 4,50
- **ENTONCES** (THEN) las ventas nuevas usan S/ 4,50
- **Y** (AND) la venta anterior conserva S/ 4,20

#### Scenario: Cambio de unidad con historial
- **DADO** (GIVEN) un producto por unidad que ya tiene ventas
- **CUANDO** (WHEN) el dueño intenta cambiarlo a kg
- **ENTONCES** (THEN) el sistema rechaza el cambio con "No se puede cambiar la unidad de un producto con movimientos"

#### Scenario: Desactivar producto
- **DADO** (GIVEN) un producto activo con ventas registradas
- **CUANDO** (WHEN) el dueño lo desactiva
- **ENTONCES** (THEN) el producto deja de aparecer en la búsqueda de la caja
- **Y** (AND) sus ventas anteriores siguen visibles en el resumen

### Requirement: Buscar producto en la caja
El sistema MUST permitir buscar productos activos por parte del nombre, sin distinguir mayúsculas ni tildes, y mostrar nombre, precio, unidad de medida y stock disponible.

#### Scenario: Búsqueda parcial sin tildes
- **DADO** (GIVEN) el producto activo "Azúcar Inventada"
- **CUANDO** (WHEN) el vendedor escribe "azucar"
- **ENTONCES** (THEN) el resultado incluye "Azúcar Inventada" con su precio en formato S/ 4,20 y su stock

#### Scenario: Sin resultados
- **DADO** (GIVEN) que ningún producto activo coincide con "xyz"
- **CUANDO** (WHEN) el vendedor busca "xyz"
- **ENTONCES** (THEN) el sistema muestra "No se encontraron productos"

### Requirement: Formato de montos y cantidades
El sistema MUST mostrar los montos en soles con el formato "S/ 12,50" (coma decimal y dos decimales). Las cantidades por kg se muestran con tres decimales y el sufijo "kg", y las cantidades por unidad como enteros.

#### Scenario: Formato de un monto
- **DADO** (GIVEN) un monto guardado de 1250 céntimos
- **CUANDO** (WHEN) se muestra en cualquier pantalla
- **ENTONCES** (THEN) aparece como "S/ 12,50"

#### Scenario: Formato de un monto con miles
- **DADO** (GIVEN) un monto guardado de 123456 céntimos
- **CUANDO** (WHEN) se muestra en cualquier pantalla
- **ENTONCES** (THEN) aparece como "S/ 1 234,56"

### Requirement: Código de barras del producto
Cada producto MUST poder tener un código de barras opcional, de solo dígitos y entre 8 y 14 caracteres, único entre todos los productos, activos o no, y comparado tal cual (sin equiparar ceros a la izquierda). Solo el dueño puede escribirlo o cambiarlo, al crear o al editar el producto. Dejarlo vacío quita el código. El vendedor nunca lo modifica.

#### Scenario: Crear producto con código
- **DADO** (GIVEN) un usuario con sesión de dueño
- **CUANDO** (WHEN) crea "Galleta Inventada" con código "2000000000046"
- **ENTONCES** (THEN) el producto queda registrado con ese código y se puede agregar en la caja escaneándolo

#### Scenario: Código con formato inválido
- **DADO** (GIVEN) un usuario con sesión de dueño
- **CUANDO** (WHEN) escribe como código "1234567", "123456789012345" o "20000A0000046"
- **ENTONCES** (THEN) el sistema no guarda el producto y muestra "El código de barras debe tener entre 8 y 14 dígitos"

#### Scenario: Código repetido
- **DADO** (GIVEN) un producto, activo o inactivo, con código "2000000000015"
- **CUANDO** (WHEN) el dueño intenta asignar el mismo código a otro producto
- **ENTONCES** (THEN) el sistema no lo guarda y muestra "Ese código de barras ya pertenece a otro producto"

#### Scenario: Editar y quitar el código
- **DADO** (GIVEN) un producto con código "2000000000015"
- **CUANDO** (WHEN) el dueño cambia el código a "2000000000053" y luego lo deja vacío
- **ENTONCES** (THEN) primero queda con el código nuevo y después sin código

#### Scenario: Formulario con código precargado
- **DADO** (GIVEN) un usuario con sesión de dueño que llega desde el aviso de código no registrado de la caja
- **CUANDO** (WHEN) se abre el formulario de nuevo producto
- **ENTONCES** (THEN) el campo "Código de barras" ya contiene el código escaneado
- **Y** (AND) si el valor recibido no tiene el formato válido, el campo queda vacío

#### Scenario: Vendedor no puede asignar códigos
- **DADO** (GIVEN) un usuario con sesión de vendedor
- **CUANDO** (WHEN) envía directamente al servidor una petición para crear o editar un producto con código
- **ENTONCES** (THEN) el sistema la rechaza con "No tienes permiso para esta acción" y no cambia ningún producto
