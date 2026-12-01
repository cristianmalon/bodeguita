# Spec Delta

## Purpose

Permite al dueño escuchar en voz las respuestas y reportes del asistente mientras atiende la tienda. El audio se genera con un servicio de voz desde el servidor y, si no está disponible, con la voz del navegador. Solo se leen textos producidos por el servidor, y no se registran ni guardan.

## ADDED Requirements

### Requirement: Botón para escuchar
Cada respuesta o reporte del panel "Asistente" MUST mostrar un botón "Escuchar" y, junto a él, el aviso "Voz generada por IA". El audio MUST empezar solo cuando el dueño pulsa el botón. Mientras suena, el botón MUST decir "Detener" y detener el audio al pulsarlo. El texto de la respuesta sigue visible.

#### Scenario: Escuchar una respuesta
- **DADO** (GIVEN) un dueño con una respuesta del asistente en pantalla
- **CUANDO** (WHEN) pulsa "Escuchar"
- **ENTONCES** (THEN) suena la respuesta, el botón pasa a "Detener" y el texto sigue visible
- **Y** (AND) al terminar el audio, el botón vuelve a "Escuchar"

#### Scenario: Detener
- **DADO** (GIVEN) una respuesta que se está escuchando
- **CUANDO** (WHEN) el dueño pulsa "Detener"
- **ENTONCES** (THEN) el audio se detiene y el botón vuelve a "Escuchar"

#### Scenario: Sin reproducción automática
- **DADO** (GIVEN) un dueño en el panel "Asistente"
- **CUANDO** (WHEN) llega una respuesta o un reporte
- **ENTONCES** (THEN) no suena nada hasta que pulse "Escuchar"

#### Scenario: Nueva pregunta mientras suena
- **DADO** (GIVEN) una respuesta que se está escuchando
- **CUANDO** (WHEN) el dueño hace otra pregunta
- **ENTONCES** (THEN) el audio anterior se detiene

#### Scenario: Doble clic en Escuchar
- **DADO** (GIVEN) una respuesta en pantalla
- **CUANDO** (WHEN) el dueño hace doble clic en "Escuchar"
- **ENTONCES** (THEN) se pide el audio una sola vez y suena una sola vez

### Requirement: Texto hablado normalizado
El servidor MUST preparar el texto que se lee de modo que las cifras suenen como se dicen en el Perú:
- montos en soles en palabras, con "sol" o "soles" y céntimos;
- cantidades en kg como kilos y gramos;
- franjas horarias de Lima como horas habladas;
- fechas con el nombre del mes.

Los guiones de lista no se leen. Los nombres de productos se leen tal como están.

#### Scenario: Monto con miles y céntimos
- **DADO** (GIVEN) una respuesta que dice "Total vendido: S/ 1 412,49"
- **CUANDO** (WHEN) se prepara el texto hablado
- **ENTONCES** (THEN) dice "Total vendido: mil cuatrocientos doce soles con cuarenta y nueve céntimos"

#### Scenario: Un sol y solo céntimos
- **DADO** (GIVEN) los montos "S/ 1,00", "S/ 0,50" y "S/ 21,00"
- **CUANDO** (WHEN) se prepara el texto hablado
- **ENTONCES** (THEN) dicen "un sol", "cincuenta céntimos" y "veintiún soles"

#### Scenario: Cantidades en kilos
- **DADO** (GIVEN) las cantidades "0,750 kg", "8,780 kg" y "2,000 kg"
- **CUANDO** (WHEN) se prepara el texto hablado
- **ENTONCES** (THEN) dicen "setecientos cincuenta gramos", "ocho kilos setecientos ochenta gramos" y "dos kilos"

#### Scenario: Franja horaria y fecha
- **DADO** (GIVEN) una respuesta con "21:00–21:59" y "17/11/2026"
- **CUANDO** (WHEN) se prepara el texto hablado
- **ENTONCES** (THEN) dicen "de nueve a diez de la noche" y "17 de noviembre de 2026"

### Requirement: Solo se leen textos del servidor
El servidor MUST firmar cada texto hablado que entrega junto con la respuesta. La firma queda ligada al dueño y al día de Lima. Al pedir el audio, el servidor MUST rechazar sin llamar al servicio de voz cualquier texto con firma ausente, alterada, de otro usuario o de otro día.

#### Scenario: Texto alterado
- **DADO** (GIVEN) un texto hablado firmado por el servidor
- **CUANDO** (WHEN) se pide el audio con una palabra cambiada y la misma firma
- **ENTONCES** (THEN) el servidor lo rechaza y no llama al servicio de voz

#### Scenario: Firma de otro día
- **DADO** (GIVEN) un texto firmado el 23 de noviembre en hora de Lima
- **CUANDO** (WHEN) se pide su audio el 24 de noviembre en hora de Lima
- **ENTONCES** (THEN) el servidor lo rechaza

### Requirement: Voz solo para el dueño
El servidor MUST validar la sesión y el rol de dueño en cada petición de audio, tomando el rol solo de la sesión. Al vendedor y a quien no tiene sesión MUST rechazarlos sin llamar al servicio de voz y sin descontar del límite.

#### Scenario: Vendedor pide audio
- **DADO** (GIVEN) un usuario con sesión de vendedor y un texto firmado para el dueño
- **CUANDO** (WHEN) pide su audio directamente al servidor
- **ENTONCES** (THEN) recibe un rechazo sin audio y el servicio de voz no se llama

#### Scenario: Sin sesión
- **DADO** (GIVEN) una petición de audio sin cookie de sesión
- **CUANDO** (WHEN) llega al servidor
- **ENTONCES** (THEN) se rechaza sin audio

### Requirement: Audio con el servicio de voz configurado
Con `VOZ_PROVEEDOR=openai` y una clave configurada, el servidor MUST generar el audio con el modelo y la voz configurados. La clave MUST leerse solo en el servidor y nunca llegar al navegador. Un texto largo se divide en partes que se reproducen en orden y sin cortes en medio de una palabra.

#### Scenario: Modelo y voz configurados
- **DADO** (GIVEN) un modelo y una voz configurados en las variables de entorno
- **CUANDO** (WHEN) el dueño pulsa "Escuchar"
- **ENTONCES** (THEN) el servidor pide el audio con ese modelo y esa voz, y el navegador no recibe la clave

#### Scenario: Reporte largo
- **DADO** (GIVEN) un reporte cuyo texto hablado supera el máximo de caracteres por petición del servicio
- **CUANDO** (WHEN) el dueño pulsa "Escuchar"
- **ENTONCES** (THEN) se escucha completo y en orden

### Requirement: Respaldo con la voz del navegador
Si no hay clave configurada, el proveedor es `navegador`, se agotó el límite diario, el servicio falla o tarda más que el tiempo máximo, el panel MUST leer el mismo texto hablado con la voz del navegador. Si el navegador no puede leer en voz alta, MUST mostrar "Este navegador no puede leer en voz alta" sin detalles técnicos.

#### Scenario: Servicio no disponible
- **DADO** (GIVEN) que el servicio de voz responde con un error o supera el tiempo máximo
- **CUANDO** (WHEN) el dueño pulsa "Escuchar"
- **ENTONCES** (THEN) la respuesta se lee con la voz del navegador

#### Scenario: Sin clave configurada
- **DADO** (GIVEN) `VOZ_PROVEEDOR=openai` sin clave configurada
- **CUANDO** (WHEN) el dueño pulsa "Escuchar"
- **ENTONCES** (THEN) la respuesta se lee con la voz del navegador y el servicio de voz no se llama

#### Scenario: Navegador sin voz
- **DADO** (GIVEN) que el servicio de voz no está disponible y el navegador no admite la lectura en voz alta
- **CUANDO** (WHEN) el dueño pulsa "Escuchar"
- **ENTONCES** (THEN) ve "Este navegador no puede leer en voz alta"

### Requirement: Límite diario de caracteres
El servidor MUST limitar los caracteres enviados al servicio de voz por dueño y día de Lima al número configurado. El límite se descuenta solo cuando se pide el audio al servicio. Si un texto supera lo que queda, MUST no llamar al servicio, y el panel lo lee con la voz del navegador.

#### Scenario: Límite agotado
- **DADO** (GIVEN) un límite de 1000 caracteres por día y un dueño que ya usó 900
- **CUANDO** (WHEN) pide escuchar un texto hablado de 300 caracteres
- **ENTONCES** (THEN) el servicio de voz no se llama, el texto se lee con la voz del navegador y el conteo sigue en 900

#### Scenario: Nuevo día
- **DADO** (GIVEN) un dueño que agotó su límite el 23 de noviembre en hora de Lima
- **CUANDO** (WHEN) pide escuchar una respuesta del 24 de noviembre en hora de Lima
- **ENTONCES** (THEN) el audio se genera con el servicio de voz

### Requirement: Modo simulado de voz
Con `VOZ_PROVEEDOR=simulado`, el servidor MUST responder a cada petición de audio válida con un audio fijo y breve, sin conectarse a ningún servicio externo. Aplica las mismas validaciones de sesión, rol, firma y límite.

#### Scenario: Escuchar en modo simulado
- **DADO** (GIVEN) `VOZ_PROVEEDOR=simulado` y una respuesta en pantalla
- **CUANDO** (WHEN) el dueño pulsa "Escuchar"
- **ENTONCES** (THEN) recibe un audio fijo sin que el servidor se conecte a ningún servicio externo

### Requirement: Voz sin registrar textos
El servidor MUST NOT escribir en registros, archivos ni en la base el texto que se lee ni el audio. Para la voz solo MUST registrar el proveedor, el resultado (correcto o tipo de falla) y la cantidad de caracteres. El navegador MUST NOT guardar el audio.

#### Scenario: Escuchar un reporte
- **DADO** (GIVEN) un reporte con nombres de productos y montos
- **CUANDO** (WHEN) el dueño lo escucha, con éxito o con falla
- **ENTONCES** (THEN) los registros y la base contienen solo el proveedor, el resultado y la cantidad de caracteres, y no el texto
