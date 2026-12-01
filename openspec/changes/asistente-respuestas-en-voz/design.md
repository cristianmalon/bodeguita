# Diseño: asistente-respuestas-en-voz

## Context

- El motivo está en `proposal.md` y el comportamiento, en `specs/voz-asistente/spec.md`.
- **Estado actual:**
  - `consultarAsistente` (`src/servidor/asistente/servicio.ts`) devuelve `{ respuesta, restantes }`;
  - `preguntarAsistenteAccion` lo envuelve con `ejecutarAccion(["dueno"])`;
  - `panel-asistente.tsx` muestra la respuesta como texto en una región `aria-live`.
- **Patrones que se reutilizan:**
  - adaptador inyectable (`ModeloAsistente`) para probar sin red;
  - límite diario atómico con `INSERT … ON CONFLICT … WHERE` (`asistente_uso`);
  - registros sin texto;
  - configuración leída en cada petición, donde un valor inválido deja la función sin configurar.
- **Speech API de OpenAI**, según su documentación vigente:
  - `POST /v1/audio/speech` recibe un `input` de hasta 4096 caracteres, una voz (recomienda `marin` o `cedar`) e `instructions`, que acepta `gpt-4o-mini-tts` para acento y tono. Devuelve `mp3` y otros formatos.
  - Los modelos `gpt-4o-mini-tts`, `tts-1` y `tts-1-hd` **se apagan el 6 de enero de 2027**. El reemplazo es la Realtime API.
  - OpenAI no entrena con estos datos y los guarda hasta 30 días para monitorear abusos. La retención cero exige aprobación.
  - Su política exige avisar al usuario que la voz es generada por IA.
- **API de Claude:** solo devuelve texto, así que no sirve para generar la voz.

## Goals / Non-Goals

**Goals:**
- Que el botón "Escuchar" nunca quede roto: si el servicio de voz no está disponible por cualquier motivo, lee la voz del navegador.
- Que las cifras suenen bien sin depender de cómo cada motor lee los números en español.
- Que la ruta de voz no se pueda usar para leer texto arbitrario con la clave de la tienda.
- Cambiar de proveedor (Realtime API, otro servicio) modificando solo un adaptador.

**Non-Goals:**
- Que el audio empiece a sonar mientras todavía se genera (streaming): cada parte se reproduce completa.
- Elegir la voz desde la interfaz.
- Cachear audio.

## Decisions

### D1. Speech API de OpenAI detrás de un adaptador `MotorVoz`
- **Interfaz:** `src/servidor/voz/motor.ts` define `MotorVoz.generar({ texto, signal, timeoutMs }) → { audio: ArrayBuffer, tipo }`.
- **Implementación real:** `motor-openai.ts` usa el SDK oficial `openai` (versión fija de al menos dos semanas, con aviso previo):
  - `client.audio.speech.create({ model, voice, input, instructions, response_format: "mp3" })` y luego `arrayBuffer()`;
  - el cliente se crea con `maxRetries: 1`, `timeout` igual al tiempo restante y el registro del SDK apagado. El nombre de la opción de registro se verifica contra el SDK.
- **Instrucciones de voz:** son fijas, en el código: español latinoamericano con acento peruano, tono claro y ritmo pausado, y leer el texto exactamente como viene.
- **Por qué la Speech API:** lee el `input` tal cual. Para cifras de ventas, eso es más importante que la naturalidad.
- **Alternativa descartada:** la Realtime API. Es conversacional, funciona por WebSocket y no pudimos confirmar que lea las cifras sin reformularlas. Se deja como seguimiento antes del apagado.
- **Alternativa descartada:** ElevenLabs. El usuario no tiene créditos y, en su plan normal, guarda el historial.

### D2. Texto hablado: función pura en `dominio/texto-hablado.ts`
`aTextoHablado(texto)` aplica estos reemplazos en orden:

| Entrada | Salida |
|---|---|
| `S/ 1 412,49` | `mil cuatrocientos doce soles con cuarenta y nueve céntimos` |
| `S/ 1,00` | `un sol` |
| `S/ 0,50` | `cincuenta céntimos` |
| `S/ 21,00` | `veintiún soles` |
| `0,750 kg` | `setecientos cincuenta gramos` |
| `8,780 kg` | `ocho kilos setecientos ochenta gramos` |
| `2,000 kg` | `dos kilos` |
| `21:00–21:59` | `de nueve a diez de la noche` |
| `17/11/2026` o `2026-11-17` | `17 de noviembre de 2026` |

- **Números en palabras:** `enPalabras(n)` cubre de 0 a 999 999 999 y apocopa "uno" a "un" o "veintiún" delante de un sustantivo.
- **Periodos del día:** se toma la hora de inicio de la franja. 0–5 es "de la madrugada", 6–11 "de la mañana", 12–18 "de la tarde" y 19–23 "de la noche". Las 12 se dicen "doce".
- **Listas:** se quitan los guiones al inicio de línea. Los demás números quedan en cifras, porque el motor los lee bien.
- **Por qué aquí:** la documentación de los motores no garantiza cómo leen los montos en español. Una función pura se prueba con los escenarios de la spec, sirve para cualquier proveedor y también alimenta la voz del navegador.

### D3. Segmentos firmados en la respuesta del asistente
- `consultarAsistente` devuelve además `voz: { texto, firma }[]`. El texto hablado se divide en segmentos de hasta 4000 caracteres, cortando al final de una línea o, si la línea es más larga, al final de una frase o palabra.
- **Firma:** `HMAC-SHA256(clave, "voz|" + usuarioId + "|" + fechaLima + "|" + texto)`, en base64url. La clave se deriva de `AUTH_SECRET` con la etiqueta `voz`. Se compara con `timingSafeEqual`.
- **Por qué firmar y no guardar:** el servidor no guarda ni el texto ni el audio (privacidad y "sin memoria"), y aun así la ruta solo acepta lo que él mismo produjo. La firma vale solo para ese dueño y ese día de Lima.
- **Alternativa descartada:** que el navegador envíe texto libre. Cualquier sesión de dueño podría usar la clave como un servicio de voz gratis.
- **Alternativa descartada:** generar el audio junto con cada respuesta. Se pagaría audio que nadie escucha.

### D4. Ruta `POST /resumen/voz` (route handler)
- **Por qué una ruta y no una server action:** el audio es binario.
- **Orden de las validaciones:**
  1. sesión y rol con el mismo `exigirUsuarioAccion(["dueno"])`; si falla, responde `401` o `403` con JSON;
  2. cuerpo `{ texto, firma }`, con tipos y largo de hasta 4000 caracteres; si falla, `400`;
  3. firma; si falla, `400`.

  Ninguna de las tres llama al servicio ni descuenta.
- **Configuración:** con `VOZ_PROVEEDOR=navegador`, sin clave o con un valor inválido, responde `200` con `{ "respaldo": "navegador" }`.
- **Límite:** se reserva el cupo (D5). Si no alcanza, responde `200` con `{ "respaldo": "navegador" }`.
- **Generación:** se llama al motor real o al simulado. Si sale bien, responde `200` con `audio/mpeg` (o `audio/wav` en el simulado), `Cache-Control: no-store`. Si falla o supera el tiempo, responde `502` o `504` con `{ "respaldo": "navegador" }`, sin detalles.
- **Middleware:** con un `POST` a esta ruta sin cookie, el middleware redirige a `/login`. El cliente lo trata como "sesión expirada" y no reproduce nada.

### D5. Límite diario de caracteres: migración `004_voz_uso`
- Tabla `voz_uso(usuario_id, fecha_lima, caracteres, PRIMARY KEY (usuario_id, fecha_lima))`.
- **Reserva atómica:** en una transacción `IMMEDIATE`, `INSERT … ON CONFLICT DO UPDATE SET caracteres = caracteres + :n WHERE caracteres + :n <= :limite`. Si no cambia ninguna fila, se usa el respaldo del navegador.
- Si la llamada falla, el cupo no se devuelve, igual que en el asistente. Se guarda solo el conteo.

### D6. Configuración `src/servidor/voz/config.ts`

| Variable | Por defecto | Rango |
|---|---|---|
| `VOZ_PROVEEDOR` | `openai` | `openai`, `navegador` o `simulado` |
| `OPENAI_API_KEY` | | requerida para `openai`; sin ella, respaldo |
| `VOZ_MODELO` | `gpt-4o-mini-tts` | |
| `VOZ_VOZ` | `marin` | |
| `VOZ_LIMITE_CARACTERES_DIARIO` | 20000 | 1000–500000 |
| `VOZ_TIEMPO_MAXIMO_MS` | 20000 | 3000–60000 |

Un valor inválido deja la voz en respaldo y registra el nombre de la variable, nunca su valor. La clave solo vive en módulos `server-only` y nunca lleva el prefijo `NEXT_PUBLIC_`.

### D7. Cliente: `useVoz` en el panel
- **Estado:** `inactivo`, `cargando` o `sonando`. Un `ref` bloquea el segundo clic, igual que en el panel.
- **Reproducción:** los segmentos se reproducen en orden. Para cada uno se pide el audio. Si llega audio, se reproduce con un único `HTMLAudioElement` y un `blob:` URL que se revoca al terminar. Si llega `respaldo`, se lee con `speechSynthesis`, buscando primero `lang` `es-PE`, luego `es-419` y luego cualquier `es`.
- **Autoplay (Safari):** el elemento `Audio` se crea y se "desbloquea" dentro del mismo clic. La voz del navegador se prepara también en el clic, con un enunciado vacío. Así las políticas de reproducción automática no bloquean el audio que llega después.
- **"Detener":** pausa el audio, cancela `speechSynthesis` y aborta las peticiones pendientes. Una pregunta nueva hace lo mismo.
- **Mensajes:** sin `speechSynthesis` se muestra "Este navegador no puede leer en voz alta". Con `401` o `403`, "Tu sesión expiró. Vuelve a iniciar sesión.". Se muestran con `MensajeError`.
- **Accesibilidad:** el botón tiene ícono y texto "Escuchar" o "Detener", `aria-describedby` apunta al aviso "Voz generada por IA" y mide 44 px como mínimo. El texto de la respuesta sigue siendo la fuente principal.

### D8. Modo simulado y pruebas
- **Simulado:** `motor-simulado.ts` devuelve un WAV de 0,3 s de silencio generado en el código, sin red.
- **E2E:** `playwright.config.ts` fija `VOZ_PROVEEDOR=simulado` y `OPENAI_API_KEY` vacía. Las pruebas verifican la petición, que haya un solo pedido con doble clic, los estados del botón, el aviso y el rechazo al vendedor.
- **Respaldo en E2E:** se prueba sustituyendo `window.speechSynthesis` con `addInitScript`, que registra el texto leído y dispara `onend`.
- **Unitarias:** el motor real se prueba con un cliente falso: modelo y voz, segmentos, error 5xx, tiempo vencido y ausencia del texto en los registros.

### D9. Registro
`registrarUsoVoz({ proveedor, resultado, caracteres })`. El resultado es `ok`, `respaldo_sin_clave`, `respaldo_limite`, `no_disponible`, `tiempo`, `firma_invalida` o `sin_permiso`. Nunca se registra el texto, el audio ni el mensaje de error del proveedor.

## Risks / Trade-offs

- **[La Speech API se apaga el 6 de enero de 2027]** → Desde ese día el servicio responderá con error, el motor lo traduce a falla y el panel usa la voz del navegador sin romperse. La migración queda en "Workflow follow-up" con fecha límite. README y CLAUDE.md muestran la fecha.
- **[El acento peruano no está confirmado]** → Se pide en `instructions`. La prueba manual (tarea 6.2) decide la voz. La guía de OpenAI dice que las voces están optimizadas para inglés.
- **[Costo]** → La documentación da US$ 12 por millón de tokens de audio de salida, sin precio por minuto. El tope diario de caracteres limita el gasto. El costo real de un reporte se medirá en la prueba manual.
- **[Privacidad: el texto con ventas y nombres de productos sale a OpenAI y se guarda hasta 30 días]** → Ninguna respuesta contiene datos de clientes, porque las consultas no los devuelven. Solo se envía al pulsar "Escuchar". El README lo advierte.
- **[Reproducción automática bloqueada en iOS]** → El audio se desbloquea en el clic (D7). Si aun así falla, se usa la voz del navegador.
- **[La normalización no cubre todos los formatos]** → Lo que no reconoce queda tal cual y el motor lo lee en cifras, que sigue siendo entendible.

## Migration Plan

1. La migración `004_voz_uso` es aditiva. Antes conviene respaldar `data/bodeguita.db`.
2. Instalar `openai` con versión fija (aviso previo) y agregar las variables a `.env.local` y a `.env.example` (aviso previo).
3. **Reversión:** basta con quitar el botón del panel. Sin clave, la voz ya funciona solo con el navegador.
