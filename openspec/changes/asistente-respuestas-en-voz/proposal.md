# Propuesta: asistente-respuestas-en-voz

## Why

El dueño usa el asistente mientras atiende la tienda y no siempre puede leer la pantalla. Escuchar la respuesta o el reporte le permite seguir con las manos ocupadas. La API de Claude solo devuelve texto, así que la voz necesita un motor aparte. Se eligió la Speech API de OpenAI porque lee exactamente el texto que recibe. Esa API se apaga el 6 de enero de 2027, por eso el diseño la aísla detrás de un adaptador y deja la voz del navegador como respaldo.

## What Changes

- **Botón "Escuchar":** aparece en cada respuesta y reporte del panel "Asistente". Nunca se reproduce solo. Mientras suena cambia a "Detener", y junto al botón se muestra el aviso "Voz generada por IA". El texto sigue visible.
- **Texto hablado normalizado en el servidor:**
  - montos en soles: "S/ 1 412,49" pasa a "mil cuatrocientos doce soles con cuarenta y nueve céntimos";
  - cantidades en kg: "0,750 kg" pasa a "setecientos cincuenta gramos";
  - franjas horarias: "21:00–21:59" pasa a "de nueve a diez de la noche";
  - fechas, y se quitan los guiones de lista.
- **Audio con OpenAI:** una ruta del servidor genera el audio con la Speech API (`gpt-4o-mini-tts`), con modelo, voz e instrucciones de tono configurables. La clave `OPENAI_API_KEY` solo se lee en el servidor.
- **Respaldo automático:** si no hay clave, se agotó el límite, el servicio falla o la API ya se apagó, el navegador lee el mismo texto con su propia voz (`speechSynthesis`). Si el navegador no tiene voz, se muestra un mensaje claro.
- **Solo se leen textos del servidor:** el servidor firma con HMAC cada texto hablado que produce. La ruta de voz solo acepta textos con firma válida, así no puede usarse para leer texto arbitrario con la clave de la tienda.
- **Controles:**
  - sesión de dueño validada en cada petición;
  - límite diario de caracteres por dueño;
  - tiempo máximo de espera;
  - modo simulado (`VOZ_PROVEEDOR=simulado`) que devuelve un audio fijo sin red, para las E2E;
  - registros sin el texto leído.
- **Configuración nueva:** `VOZ_PROVEEDOR`, `OPENAI_API_KEY`, `VOZ_MODELO`, `VOZ_VOZ`, `VOZ_LIMITE_CARACTERES_DIARIO` y `VOZ_TIEMPO_MAXIMO_MS`. Se agregarán a `.env.example` avisando antes de modificarlo.

## Capabilities

### New Capabilities
- `voz-asistente`: escuchar en voz las respuestas y reportes del asistente del dueño. Cubre el botón y el aviso, el texto hablado normalizado, la generación del audio en el servidor con su respaldo en el navegador, las firmas, el acceso solo para el dueño, los límites, el modo simulado y la privacidad.

### Modified Capabilities
- Ninguna. El panel "Asistente" (`asistente-dueno`) mantiene sus requisitos. El botón y su comportamiento se especifican en la capacidad nueva.

## Fuera de alcance

- Dictar preguntas por voz (voz a texto). En el celular, el micrófono del teclado ya escribe en el campo de la pregunta.
- Reproducción automática al llegar una respuesta.
- Migración a la Realtime API de OpenAI. Queda como seguimiento antes del 6 de enero de 2027 y requiere comprobar antes que lea las cifras sin cambiarlas.
- ElevenLabs y otros proveedores de voz.
- Elegir la voz o la velocidad desde la interfaz: solo por variables de entorno.
- Guardar audio en el servidor o en el navegador.

## Impact

- **Código nuevo:**
  - `src/servidor/dominio/texto-hablado.ts`: números a palabras en español y normalización. Es una función pura.
  - `src/servidor/voz/`: configuración, firma, límite, adaptador `MotorVoz` con OpenAI y modo simulado.
  - una ruta `src/app/(app)/resumen/voz/route.ts` que devuelve el audio.
  - el botón en `panel-asistente.tsx`.
- **Código modificado:**
  - `servicio.ts` y la acción del asistente devuelven además los segmentos de texto hablado firmados;
  - una migración `004` crea la tabla `voz_uso`, con el conteo diario de caracteres.
- **Dependencia nueva:** el SDK oficial `openai`, con versión fija y aviso previo.
- **Configuración:**
  - `.env.local` y `.env.example` (con aviso);
  - `playwright.config.ts` fija `VOZ_PROVEEDOR=simulado`.
- **Pruebas:**
  - unitarias de la normalización, las firmas, el límite y el adaptador con un cliente falso;
  - E2E del botón, el aviso, el respaldo en el navegador y el rechazo al vendedor.
- **Documentación:** README y CLAUDE.md, incluida la fecha de apagado de la API.
