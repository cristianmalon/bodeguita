# clientes Specification

## Purpose

Registra a quién se le vende: clientes con nombre y documento (DNI o RUC), un cliente por defecto "Cliente varios" y la creación rápida de clientes desde la caja, sin salir del cobro.

## Requirements

### Requirement: Datos del cliente
Cada cliente MUST tener un nombre no vacío y un documento opcional: DNI de exactamente 8 dígitos o RUC de exactamente 11 dígitos. El tipo de documento se deduce de su largo. Solo se valida el formato, sin dígito verificador ni consultas externas; un documento con espacios, guiones u otros caracteres se rechaza sin quitarlos. Un mismo documento no puede pertenecer a dos clientes.

#### Scenario: Cliente con DNI
- **DADO** (GIVEN) un usuario con sesión de vendedor
- **CUANDO** (WHEN) crea el cliente "Rosa Inventada" con documento "00000001"
- **ENTONCES** (THEN) el cliente queda registrado con DNI "00000001"

#### Scenario: Cliente con RUC
- **DADO** (GIVEN) un usuario con sesión de dueño
- **CUANDO** (WHEN) crea el cliente "Bodega Inventada SAC" con documento "20000000001"
- **ENTONCES** (THEN) el cliente queda registrado con RUC "20000000001"

#### Scenario: Documento con formato inválido
- **DADO** (GIVEN) un usuario con sesión de vendedor
- **CUANDO** (WHEN) intenta crear un cliente con documento "1234567", "123456789" o "2000000000A"
- **ENTONCES** (THEN) el sistema no lo crea y muestra "El documento debe ser un DNI de 8 dígitos o un RUC de 11 dígitos"

#### Scenario: RUC con 10 o 12 dígitos
- **DADO** (GIVEN) un usuario con sesión de vendedor
- **CUANDO** (WHEN) intenta crear un cliente con documento "2000000000" o "200000000012"
- **ENTONCES** (THEN) el sistema no lo crea y muestra "El documento debe ser un DNI de 8 dígitos o un RUC de 11 dígitos"

#### Scenario: Documento con espacios o guiones
- **DADO** (GIVEN) un usuario con sesión de vendedor
- **CUANDO** (WHEN) intenta crear un cliente con documento " 00000001", "0000 0001" o "20-000000001"
- **ENTONCES** (THEN) el sistema no lo crea, no quita esos caracteres y muestra "El documento debe ser un DNI de 8 dígitos o un RUC de 11 dígitos"

#### Scenario: Documento repetido
- **DADO** (GIVEN) un cliente registrado con documento "00000001"
- **CUANDO** (WHEN) se intenta crear otro cliente con el mismo documento
- **ENTONCES** (THEN) el sistema no lo crea y muestra "Ya existe un cliente con ese documento"

### Requirement: Cliente por defecto
El sistema MUST tener siempre el cliente "Cliente varios", sin documento, que se usa por defecto en cada cobro. Nadie puede modificarlo, eliminarlo ni crear otro cliente con ese nombre.

#### Scenario: Cliente por defecto en la hoja de cobro
- **DADO** (GIVEN) un carrito con productos
- **CUANDO** (WHEN) el vendedor abre la hoja de cobro
- **ENTONCES** (THEN) el cliente seleccionado es "Cliente varios"

#### Scenario: Nombre reservado
- **DADO** (GIVEN) un usuario con sesión de dueño
- **CUANDO** (WHEN) intenta crear un cliente llamado "cliente varios"
- **ENTONCES** (THEN) el sistema no lo crea y muestra "Ese nombre está reservado"

### Requirement: Crear clientes desde la caja
El vendedor y el dueño MUST poder crear clientes. La sesión y el rol se validan en el servidor. Desde la hoja de cobro, un cliente recién creado queda seleccionado para el cobro en curso. Un mismo envío del formulario crea como máximo un cliente: la repetición devuelve el cliente ya creado.

#### Scenario: Agregar cliente en la hoja de cobro
- **DADO** (GIVEN) la hoja de cobro abierta y una búsqueda de cliente "Rosa" sin resultados
- **CUANDO** (WHEN) el vendedor elige "Agregar cliente", escribe "Rosa Inventada" y el documento "00000001", y guarda
- **ENTONCES** (THEN) la hoja sigue abierta con "Rosa Inventada" seleccionada como cliente
- **Y** (AND) el carrito, el comprobante y el método de pago no cambian

#### Scenario: Doble clic en Guardar
- **DADO** (GIVEN) el formulario "Agregar cliente" con "Luis Inventado" y sin documento
- **CUANDO** (WHEN) el vendedor hace doble clic en "Guardar"
- **ENTONCES** (THEN) se crea un solo cliente "Luis Inventado"
- **Y** (AND) la segunda petición devuelve ese mismo cliente, que queda seleccionado

#### Scenario: Sin sesión
- **DADO** (GIVEN) una petición de creación de cliente sin sesión válida
- **CUANDO** (WHEN) llega al servidor
- **ENTONCES** (THEN) el sistema la rechaza y no crea ningún cliente

### Requirement: Buscar clientes
El selector de cliente MUST permitir buscar por parte del nombre, sin distinguir mayúsculas ni tildes, o por el documento completo (8 u 11 dígitos exactos). Muestra el nombre y el documento de cada resultado. Al vendedor, el servidor le envía el documento enmascarado, con solo los 4 últimos dígitos visibles (por ejemplo "DNI ••••0001").

#### Scenario: Búsqueda por nombre
- **DADO** (GIVEN) el cliente "Rosa Inventada" con DNI "00000001"
- **CUANDO** (WHEN) el vendedor escribe "rosa" en el selector de cliente
- **ENTONCES** (THEN) aparece "Rosa Inventada" con "DNI ••••0001"
- **Y** (AND) la respuesta del servidor no contiene "00000001"

#### Scenario: Búsqueda por documento
- **DADO** (GIVEN) el cliente "Bodega Inventada SAC" con RUC "20000000001"
- **CUANDO** (WHEN) el vendedor escribe "20000000001"
- **ENTONCES** (THEN) aparece "Bodega Inventada SAC" con "RUC ••••0001"

#### Scenario: Documento parcial
- **DADO** (GIVEN) el cliente "Bodega Inventada SAC" con RUC "20000000001"
- **CUANDO** (WHEN) el vendedor escribe "2000000"
- **ENTONCES** (THEN) ese cliente no aparece por coincidencia de documento

#### Scenario: Sin resultados
- **DADO** (GIVEN) que ningún cliente coincide con "xyz"
- **CUANDO** (WHEN) el vendedor busca "xyz"
- **ENTONCES** (THEN) el selector muestra "No se encontraron clientes" y la opción "Agregar cliente"

### Requirement: Datos personales fuera de los logs
El sistema MUST NOT escribir el nombre ni el documento de un cliente en los logs del servidor, ni siquiera ante un error inesperado al crear un cliente o al cobrar.

#### Scenario: Error inesperado al crear un cliente
- **DADO** (GIVEN) un fallo inesperado de la base de datos al crear el cliente "Rosa Inventada" con DNI "00000001"
- **CUANDO** (WHEN) el servidor registra el error
- **ENTONCES** (THEN) el log no contiene "Rosa Inventada" ni "00000001"
- **Y** (AND) el usuario ve un mensaje genérico de error
