# Spec Delta: despliegue

## Purpose

Define cómo se protege y se opera la base de datos de Bodeguita cuando la app corre desplegada: quién puede conectarse y con qué privilegios, dónde viven las credenciales, cómo cambia el esquema y qué nunca llega a los registros.

## ADDED Requirements

### Requirement: Base fuera de la API pública
Los datos de la tienda MUST NOT poder leerse ni modificarse por la API pública del proveedor de la base (REST o GraphQL), ni con la clave pública ni con una sesión de su servicio de autenticación. Solo el servidor de la app accede a la base, con su propia sesión y sus propios roles.

#### Scenario: Lectura con la clave pública
- **DADO** (GIVEN) la base con el producto "Gaseosa Inventada 500 ml" y el cliente "Rosa Inventada"
- **CUANDO** (WHEN) alguien consulta las tablas de productos, clientes, usuarios, sesiones o ventas por la API pública con la clave pública
- **ENTONCES** (THEN) la respuesta no trae ninguna fila ni ningún dato de esas tablas

#### Scenario: Escritura con la clave pública
- **DADO** (GIVEN) la base con el producto "Gaseosa Inventada 500 ml" a S/ 2,50
- **CUANDO** (WHEN) alguien intenta cambiar su precio a S/ 0,10 por la API pública
- **ENTONCES** (THEN) la petición se rechaza y el precio sigue en S/ 2,50

#### Scenario: Tabla nueva
- **DADO** (GIVEN) una migración nueva que crea una tabla
- **CUANDO** (WHEN) se aplica
- **ENTONCES** (THEN) esa tabla tampoco es accesible por la API pública

### Requirement: Credenciales solo en variables de entorno
Las cadenas de conexión a la base y sus contraseñas MUST leerse solo de variables de entorno del servidor. MUST NOT estar en archivos del repositorio ni en el código que llega al navegador, ni mostrarse en registros ni en mensajes de error.

#### Scenario: Falta la cadena de conexión
- **DADO** (GIVEN) el servidor sin la variable de la cadena de conexión de la app
- **CUANDO** (WHEN) llega una petición que necesita la base
- **ENTONCES** (THEN) el usuario ve un mensaje genérico de error
- **Y** (AND) el registro indica el nombre de la variable que falta, sin ningún valor

#### Scenario: Código del navegador
- **DADO** (GIVEN) la app compilada para producción
- **CUANDO** (WHEN) se revisan los archivos que se envían al navegador
- **ENTONCES** (THEN) no contienen ninguna cadena de conexión, contraseña de la base ni nombre de host de la base

### Requirement: Privilegios mínimos de la app
La app MUST conectarse con un rol que solo puede leer, insertar, actualizar y borrar datos en las tablas de la tienda. Ese rol MUST NOT poder crear, cambiar ni borrar tablas, ni cambiar permisos o roles.

#### Scenario: La app intenta cambiar el esquema
- **DADO** (GIVEN) una conexión con el rol de la app
- **CUANDO** (WHEN) intenta borrar la tabla de ventas o quitar la restricción de stock no negativo
- **ENTONCES** (THEN) la base lo rechaza y el esquema no cambia

### Requirement: Asistente con rol de solo lectura
Las consultas del asistente MUST correr con un rol de la base que solo puede leer productos, ventas y líneas de venta. MUST NOT leer clientes, usuarios, sesiones ni el uso del asistente, ni el nombre o documento del cliente guardados en cada venta, y MUST NOT poder escribir nada.

#### Scenario: Escritura con el rol de lectura
- **DADO** (GIVEN) una conexión con el rol de lectura del asistente
- **CUANDO** (WHEN) intenta cambiar el stock del producto "Gaseosa Inventada 500 ml" o insertar una venta
- **ENTONCES** (THEN) la base lo rechaza y los datos no cambian

#### Scenario: Datos de clientes con el rol de lectura
- **DADO** (GIVEN) una venta de hoy a "Rosa Inventada" con DNI "00000001"
- **CUANDO** (WHEN) el rol de lectura del asistente intenta leer la tabla de clientes, o el nombre o el documento del cliente de esa venta
- **ENTONCES** (THEN) la base lo rechaza

#### Scenario: Consultas del asistente con datos
- **DADO** (GIVEN) ventas de hoy de "Gaseosa Inventada 500 ml"
- **CUANDO** (WHEN) el dueño pide "Más vendidos de la semana", "Horas de más ventas", "Qué reponer" y "Ganancia de hoy"
- **ENTONCES** (THEN) las cuatro respuestas traen los datos de esas ventas, leídos con el rol de solo lectura

### Requirement: Esquema solo con migraciones manuales
El esquema de la base MUST cambiar solo con migraciones versionadas en el repositorio, aplicadas a mano por una persona con el rol de migraciones. La app MUST NOT crear ni cambiar tablas al arrancar ni al atender peticiones.

#### Scenario: Arranque con migraciones pendientes
- **DADO** (GIVEN) una migración nueva en el repositorio que aún no se aplicó
- **CUANDO** (WHEN) la app arranca y atiende una petición
- **ENTONCES** (THEN) la app no aplica esa migración y el esquema de la base no cambia

#### Scenario: Base nueva
- **DADO** (GIVEN) una base vacía
- **CUANDO** (WHEN) se aplican todas las migraciones
- **ENTONCES** (THEN) existe el cliente "Cliente varios" y las restricciones de stock no negativo, clave de cobro única, código de barras único y factura con RUC

### Requirement: Siembra solo en bases locales
El comando que borra la base y carga datos de ejemplo MUST negarse a correr si la base no está en la máquina local (localhost, 127.0.0.1 o ::1). En ese caso termina con error y no borra ni escribe nada. Los datos de ejemplo MUST ser inventados.

#### Scenario: Siembra contra una base remota
- **DADO** (GIVEN) la cadena de conexión apunta a un host que no es local
- **CUANDO** (WHEN) se ejecuta la siembra, incluso con la opción que omite la confirmación
- **ENTONCES** (THEN) termina con "La siembra solo puede correr contra una base local" y la base no cambia

#### Scenario: Siembra local
- **DADO** (GIVEN) la cadena de conexión apunta a localhost
- **CUANDO** (WHEN) se ejecuta la siembra y se confirma
- **ENTONCES** (THEN) la base queda con los usuarios dueño y vendedor de prueba y productos inventados

### Requirement: Errores de la base sin datos en los registros
Ante un error inesperado de la base, el servidor MUST registrar solo la acción, el tipo de error y su código. MUST NOT registrar el mensaje, el detalle, los parámetros ni la consulta, porque pueden traer nombres, documentos o montos.

#### Scenario: Error con detalle de valores
- **DADO** (GIVEN) un error de la base cuyo detalle menciona el documento "00000001"
- **CUANDO** (WHEN) el servidor lo registra
- **ENTONCES** (THEN) el registro contiene el código del error
- **Y** (AND) no contiene "00000001" ni el texto del detalle
