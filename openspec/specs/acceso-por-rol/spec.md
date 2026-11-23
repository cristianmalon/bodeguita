# acceso-por-rol Specification

## Purpose

Controla quién entra a Bodeguita y qué puede ver o hacer cada rol (dueño o vendedor). Toda decisión de acceso se toma en el servidor a partir de la sesión.

## Requirements

### Requirement: Inicio de sesión
El sistema MUST exigir una sesión iniciada para acceder a cualquier pantalla o acción, salvo la pantalla de inicio de sesión. Las credenciales se verifican contra contraseñas guardadas como hash y nunca en texto plano.

#### Scenario: Credenciales correctas
- **DADO** (GIVEN) un usuario vendedor registrado
- **CUANDO** (WHEN) ingresa su correo y contraseña correctos
- **ENTONCES** (THEN) el sistema inicia la sesión y lo lleva a la caja

#### Scenario: Credenciales incorrectas
- **DADO** (GIVEN) un usuario registrado
- **CUANDO** (WHEN) ingresa una contraseña incorrecta
- **ENTONCES** (THEN) el sistema muestra "Correo o contraseña incorrectos" sin indicar cuál de los dos falló y no inicia la sesión

#### Scenario: Acceso sin sesión
- **DADO** (GIVEN) un visitante sin sesión
- **CUANDO** (WHEN) abre la caja, productos o el resumen
- **ENTONCES** (THEN) el sistema lo redirige al inicio de sesión

### Requirement: Cierre de sesión
El sistema MUST permitir cerrar la sesión e invalidarla en el servidor, de modo que la cookie anterior deje de servir.

#### Scenario: Cerrar sesión
- **DADO** (GIVEN) un usuario con sesión iniciada
- **CUANDO** (WHEN) pulsa "Cerrar sesión"
- **ENTONCES** (THEN) el sistema invalida la sesión y una petición posterior con la misma cookie se trata como sin sesión

### Requirement: Permisos por rol validados en el servidor
El sistema MUST determinar el rol únicamente a partir de la sesión del servidor y MUST validarlo en cada página y en cada acción que lee o modifica datos. Ignora cualquier rol, precio, costo o total que envíe el cliente.

#### Scenario: Vendedor intenta una acción del dueño
- **DADO** (GIVEN) un usuario con sesión de vendedor
- **CUANDO** (WHEN) envía directamente al servidor una petición para crear un producto, editar un precio o ajustar stock
- **ENTONCES** (THEN) el sistema rechaza la acción con "No tienes permiso para esta acción" y no modifica ningún dato

#### Scenario: Vendedor abre la pantalla de productos
- **DADO** (GIVEN) un usuario con sesión de vendedor
- **CUANDO** (WHEN) navega a la pantalla de productos
- **ENTONCES** (THEN) el sistema no muestra la pantalla y le indica que no tiene permiso

#### Scenario: Dueño accede a todo
- **DADO** (GIVEN) un usuario con sesión de dueño
- **CUANDO** (WHEN) navega a la caja, productos o el resumen
- **ENTONCES** (THEN) el sistema le muestra cada pantalla

### Requirement: Costos y ganancias ocultos para el vendedor
El sistema MUST NOT enviar costos ni ganancias al navegador en ninguna respuesta destinada a una sesión de vendedor, aunque no se muestren en pantalla.

#### Scenario: Datos de producto en la caja
- **DADO** (GIVEN) un usuario con sesión de vendedor en la caja
- **CUANDO** (WHEN) busca un producto
- **ENTONCES** (THEN) la respuesta incluye nombre, precio, unidad de medida y stock, y no incluye el costo

#### Scenario: Resumen visto por el vendedor
- **DADO** (GIVEN) un usuario con sesión de vendedor
- **CUANDO** (WHEN) abre el resumen del día
- **ENTONCES** (THEN) la respuesta no incluye la ganancia ni ningún costo
