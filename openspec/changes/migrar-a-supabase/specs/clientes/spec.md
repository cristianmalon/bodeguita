# Spec Delta: clientes

## MODIFIED Requirements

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

#### Scenario: Dos altas simultáneas del mismo envío
- **DADO** (GIVEN) un envío del formulario "Agregar cliente" con "Luis Inventado" y sin documento
- **CUANDO** (WHEN) llegan al servidor a la vez dos peticiones con el mismo identificador de alta
- **ENTONCES** (THEN) se crea un solo cliente "Luis Inventado"
- **Y** (AND) las dos peticiones reciben ese mismo cliente, sin mensaje de error

#### Scenario: Sin sesión
- **DADO** (GIVEN) una petición de creación de cliente sin sesión válida
- **CUANDO** (WHEN) llega al servidor
- **ENTONCES** (THEN) el sistema la rechaza y no crea ningún cliente

### Requirement: Datos personales fuera de los logs
El sistema MUST NOT escribir el nombre ni el documento de un cliente en los logs del servidor, ni siquiera ante un error inesperado al crear un cliente o al cobrar.

#### Scenario: Error inesperado al crear un cliente
- **DADO** (GIVEN) un fallo inesperado de la base de datos al crear el cliente "Rosa Inventada" con DNI "00000001"
- **CUANDO** (WHEN) el servidor registra el error
- **ENTONCES** (THEN) el log no contiene "Rosa Inventada" ni "00000001"
- **Y** (AND) el usuario ve un mensaje genérico de error

#### Scenario: Documento repetido
- **DADO** (GIVEN) el cliente "Rosa Inventada" con DNI "00000001"
- **CUANDO** (WHEN) el vendedor intenta crear "Rosa Otra Inventada" con el mismo DNI "00000001"
- **ENTONCES** (THEN) ve "Ya existe un cliente con ese documento" y no se crea ningún cliente
- **Y** (AND) el log no contiene "00000001" ni "Rosa Otra Inventada"
