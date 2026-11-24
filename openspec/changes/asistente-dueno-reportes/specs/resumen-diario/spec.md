# Spec Delta

## ADDED Requirements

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
