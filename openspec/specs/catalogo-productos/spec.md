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
