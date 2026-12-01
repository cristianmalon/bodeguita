# Spec Delta: resumen-diario

## REMOVED Requirements

### Requirement: Indicadores de ventas del día
**Reason**: Su escenario "Ventas anteriores con Yape y Plin" describe la conversión de ventas guardadas en SQLite antes de la migración `002`. La base de Postgres empieza vacía y solo acepta `billetera`, así que ese caso ya no puede ocurrir. Una actualización (MODIFIED) no puede quitar un escenario, por eso el requisito se reemplaza.
**Migration**: El mismo comportamiento, sin el escenario de las ventas antiguas, queda en el requisito nuevo "Totales del día por método de pago".

## ADDED Requirements

### Requirement: Totales del día por método de pago
El resumen MUST mostrar el total vendido, el número de ventas y el total y número de ventas por cada método de pago (Efectivo, Yape / Plin y Tarjeta), incluidos los métodos sin ventas, que aparecen en S/ 0,00. Lo ven el vendedor y el dueño.

#### Scenario: Día con ventas
- **DADO** (GIVEN) tres ventas hoy: S/ 10,00 en Efectivo, S/ 5,50 en Yape / Plin y S/ 4,50 en Efectivo
- **CUANDO** (WHEN) se abre el resumen
- **ENTONCES** (THEN) muestra total S/ 20,00 y 3 ventas
- **Y** (AND) Efectivo S/ 14,50 (2), Yape / Plin S/ 5,50 (1) y Tarjeta S/ 0,00 (0)

#### Scenario: Día sin ventas
- **DADO** (GIVEN) que hoy no hay ventas
- **CUANDO** (WHEN) se abre el resumen
- **ENTONCES** (THEN) muestra total S/ 0,00, 0 ventas y el mensaje "Aún no hay ventas hoy"
