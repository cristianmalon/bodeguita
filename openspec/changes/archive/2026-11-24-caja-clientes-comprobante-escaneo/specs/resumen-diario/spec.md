# Spec Delta

## MODIFIED Requirements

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
