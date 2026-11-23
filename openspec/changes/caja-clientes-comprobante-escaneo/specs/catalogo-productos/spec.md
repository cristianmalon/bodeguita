# Spec Delta

## ADDED Requirements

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
