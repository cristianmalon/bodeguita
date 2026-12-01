# resumen-diario Specification

## Purpose

Muestra cómo va el día de la tienda: cuánto se vendió, cuántas ventas hubo, cómo se pagó, qué se vendió más y qué productos tienen stock bajo. La ganancia solo la ve el dueño.

## Requirements

### Requirement: Día según la hora de Lima
El resumen MUST considerar como "hoy" el día calendario en la hora de Lima (UTC−5), de 00:00 a 23:59:59. Las fechas se guardan en UTC y se muestran en la hora de Lima.

#### Scenario: Venta de la noche
- **DADO** (GIVEN) una venta registrada a las 02:30 UTC del 24 de noviembre (21:30 del 23 de noviembre en Lima)
- **CUANDO** (WHEN) se consulta el resumen el 23 de noviembre en Lima
- **ENTONCES** (THEN) la venta se incluye en el resumen del 23 de noviembre

#### Scenario: Venta de la madrugada
- **DADO** (GIVEN) una venta registrada a las 05:10 UTC del 24 de noviembre (00:10 del 24 de noviembre en Lima)
- **CUANDO** (WHEN) se consulta el resumen el 23 de noviembre en Lima
- **ENTONCES** (THEN) la venta no se incluye

### Requirement: Indicadores de ventas del día
El resumen MUST mostrar el total vendido, el número de ventas y el total y número de ventas por cada método de pago (Efectivo, Yape / Plin y Tarjeta), incluidos los métodos sin ventas, que aparecen en S/ 0,00. Las ventas registradas antes de este cambio con Yape o con Plin se cuentan en "Yape / Plin". Lo ven el vendedor y el dueño.

#### Scenario: Día con ventas
- **DADO** (GIVEN) tres ventas hoy: S/ 10,00 en Efectivo, S/ 5,50 en Yape / Plin y S/ 4,50 en Efectivo
- **CUANDO** (WHEN) se abre el resumen
- **ENTONCES** (THEN) muestra total S/ 20,00 y 3 ventas
- **Y** (AND) Efectivo S/ 14,50 (2), Yape / Plin S/ 5,50 (1) y Tarjeta S/ 0,00 (0)

#### Scenario: Día sin ventas
- **DADO** (GIVEN) que hoy no hay ventas
- **CUANDO** (WHEN) se abre el resumen
- **ENTONCES** (THEN) muestra total S/ 0,00, 0 ventas y el mensaje "Aún no hay ventas hoy"

#### Scenario: Ventas anteriores con Yape y Plin
- **DADO** (GIVEN) dos ventas de hoy registradas antes de este cambio, una con Yape por S/ 3,00 y otra con Plin por S/ 2,00
- **CUANDO** (WHEN) se aplica la actualización de la base de datos y se abre el resumen
- **ENTONCES** (THEN) "Yape / Plin" muestra S/ 5,00 (2)

### Requirement: Productos más vendidos
El resumen MUST mostrar hasta 5 productos más vendidos del día, ordenados por importe vendido de mayor a menor, con su cantidad vendida en su unidad de medida. Si dos productos empatan en importe, se ordenan por nombre.

#### Scenario: Más de cinco productos vendidos
- **DADO** (GIVEN) ventas de hoy que incluyen 7 productos distintos
- **CUANDO** (WHEN) se abre el resumen
- **ENTONCES** (THEN) se listan los 5 con mayor importe vendido, cada uno con su importe y su cantidad (por ejemplo, "3,250 kg" o "12")

#### Scenario: Producto desactivado
- **DADO** (GIVEN) un producto vendido hoy que luego se desactivó
- **CUANDO** (WHEN) se abre el resumen
- **ENTONCES** (THEN) sus ventas cuentan igual, con el nombre que tenía al momento de la venta

### Requirement: Stock bajo en el resumen
El resumen MUST listar los productos activos con stock bajo, con su stock actual y su stock mínimo.

#### Scenario: Productos con stock bajo
- **DADO** (GIVEN) dos productos activos con stock menor o igual a su mínimo
- **CUANDO** (WHEN) se abre el resumen
- **ENTONCES** (THEN) ambos aparecen en la sección "Stock bajo" con su stock actual y su mínimo

### Requirement: Ganancia solo para el dueño
El resumen MUST mostrar al dueño la ganancia del día: la suma de cada línea vendida de su subtotal menos el costo unitario guardado en la venta por la cantidad, redondeado al céntimo por línea. Al vendedor MUST NOT mostrarle ni enviarle la ganancia.

#### Scenario: Ganancia vista por el dueño
- **DADO** (GIVEN) una venta de hoy de 2 unidades a S/ 4,20 con costo unitario guardado de S/ 3,50
- **CUANDO** (WHEN) el dueño abre el resumen
- **ENTONCES** (THEN) la ganancia del día es S/ 1,40

#### Scenario: Cambio de costo posterior
- **DADO** (GIVEN) una venta de hoy registrada con costo unitario S/ 3,50
- **CUANDO** (WHEN) el dueño cambia luego el costo del producto a S/ 4,00 y abre el resumen
- **ENTONCES** (THEN) la ganancia de esa venta se sigue calculando con S/ 3,50

#### Scenario: Vendedor abre el resumen
- **DADO** (GIVEN) un usuario con sesión de vendedor
- **CUANDO** (WHEN) abre el resumen
- **ENTONCES** (THEN) ve los demás indicadores, pero no la ganancia, y la respuesta del servidor no la contiene

### Requirement: Panel del asistente solo para el dueño
Resumen del día MUST mostrar al dueño el panel "Asistente" debajo de los indicadores del día. Al vendedor MUST NOT mostrarle el panel ni enviarle sus datos, y los demás indicadores del resumen no cambian para ningún rol.

#### Scenario: Dueño abre el resumen
- **DADO** (GIVEN) un usuario con sesión de dueño
- **CUANDO** (WHEN) abre Resumen del día
- **ENTONCES** (THEN) ve los indicadores del día y el panel "Asistente" con sus preguntas rápidas, la caja de texto y el botón "Reporte con IA"

#### Scenario: Vendedor abre el resumen
- **DADO** (GIVEN) un usuario con sesión de vendedor
- **CUANDO** (WHEN) abre Resumen del día
- **ENTONCES** (THEN) ve los indicadores sin ganancia y no ve el panel "Asistente"
- **Y** (AND) la respuesta del servidor no contiene el panel, el botón "Reporte con IA" ni las preguntas restantes
