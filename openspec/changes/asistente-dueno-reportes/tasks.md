# Tareas: asistente-dueno-reportes

Cada bloque dura 2 horas o menos. Las pruebas se escriben a partir de los escenarios de `specs/`, no del código: si el código no cumple un escenario, la prueba falla y se avisa. Antes de correr las E2E hay que detener `npm run dev`.

## 1. Base de datos y consultas de solo lectura

- [x] 1.1 Agregar la migración `003_asistente_uso` en `src/servidor/db/migraciones.ts` (D7). Verificar con una prueba en `tests/unit/` que la tabla existe después de migrar una base 002, que `foreign_keys` sigue en 1 y que `npm run db:migrar` no falla sobre una copia de la base local.
- [x] 1.2 Crear `obtenerDbLectura()`: una conexión singleton con `readonly: true` y `busy_timeout`, y un ayudante que rechaza las sentencias con `reader !== true` (D3). Verificar con pruebas unitarias que un `UPDATE` hecho por esa conexión o por el ayudante lanza un error y que la base no cambia.
- [x] 1.3 Implementar en `src/servidor/asistente/consultas.ts` las cinco consultas, con validación de fechas y rango y montos formateados (D2). Verificar con `tests/unit/asistente-consultas.test.ts`, a partir de los escenarios:
  - "Más vendidos de la semana", incluido el empate por nombre;
  - "Qué reponer", donde el producto inactivo no aparece;
  - "Venta de la noche" en la franja de 21:00 de Lima;
  - "Periodo sin datos" con `sinDatos`;
  - la ganancia de S/ 1,40;
  - un rango inválido que devuelve `error`;
  - ninguna consulta devuelve clientes, documentos, usuarios ni costos unitarios.

## 2. Servicio, configuración, límite y modo simulado

- [x] 2.1 Crear `src/servidor/asistente/config.ts`, con valores por defecto, rangos y la regla de que un valor inválido deja el asistente como "no configurado" (D10). Verificar con pruebas unitarias los valores por defecto, los valores fuera de rango y que el registro de una variable inválida incluye su nombre y nunca su valor.
- [x] 2.2 Implementar la reserva atómica de cupo y el cálculo de preguntas restantes (D7). Verificar con pruebas unitarias los escenarios "Límite alcanzado" (con límite 3), "Nuevo día" (00:05 de Lima) y "Dos pestañas al mismo tiempo" (dos reservas con 1 cupo: solo una pasa).
- [x] 2.3 Implementar `src/servidor/asistente/simulado.ts`, con plantillas y palabras clave, sin red (D6). Verificar con pruebas unitarias:
  - "Pregunta rápida en modo simulado" (S/ 1,40);
  - "Pregunta no reconocida en modo simulado";
  - "Pregunta fuera de los datos disponibles";
  - "Pedido de cambiar datos": el precio, el stock y las ventas quedan iguales;
  - "Sin memoria entre preguntas";
  - "Reporte de la semana", con al menos una sugerencia de reponer;
  - "Reporte de un día sin ventas", sin cifras inventadas.
- [x] 2.4 Implementar `consultarAsistente` en `src/servidor/asistente/servicio.ts`: rol, validación de la entrada (identificadores de preguntas rápidas y periodo; texto de 1 a 500 caracteres), configuración, cupo, despacho, filtro de secretos (D8) y `registrarUsoAsistente` (D9). Verificar con pruebas unitarias:
  - el vendedor se rechaza sin ejecutar consultas ni descontar;
  - "Pregunta vacía" y "Pregunta demasiado larga" no descuentan;
  - "Sin clave configurada" no descuenta;
  - "Texto generado con un secreto" y "Pedido de la clave";
  - "Pregunta con nombre de cliente": con un espía sobre `console.*`, ninguna línea contiene la pregunta, la respuesta ni el nombre, y la base solo guarda el conteo.

## 3. Modo real con la API de Claude

- [x] 3.1 Avisar al usuario la versión exacta de `@anthropic-ai/sdk` antes de instalarla, instalarla y crear `src/servidor/asistente/modelo.ts` con la interfaz `ModeloAsistente` y su implementación real: `maxRetries: 1` y registro del SDK apagado. Contrastar los nombres de las clases de error y de las opciones `signal`, `timeout` y `logLevel` con la documentación oficial del SDK (D4, D9). Verificar con `npx tsc --noEmit` y con `npm audit`, informando el resultado.
- [x] 3.2 Implementar el bucle de herramientas en `src/servidor/asistente/real.ts` (D4 y D5):
  - herramientas `strict` y `tool_choice` automático;
  - prompt de sistema con la fecha de Lima;
  - cuatro vueltas como máximo;
  - plazo total con `AbortController`;
  - lectura de `stop_reason` antes que del contenido y mapeo de los errores tipados.

  Verificar con `tests/unit/asistente-real.test.ts` y un modelo falso:
  - "Modelo configurado": se usan el modelo y el tope configurados;
  - un `tool_use` seguido de `end_turn` responde con los datos;
  - "Tiempo de espera superado", con un plazo corto;
  - "Servicio no disponible", con un error 529 o 500, sin detalles internos;
  - "Respuesta cortada";
  - "El modelo se niega a responder";
  - cinco vueltas de herramientas terminan con el mensaje de rechazo;
  - "Producto con instrucciones en el nombre": el nombre solo viaja dentro de un `tool_result`.

## 4. Acción, panel y pruebas E2E

- [x] 4.1 Crear `preguntarAsistenteAccion` en `src/app/(app)/resumen/acciones.ts` con `ejecutarAccion(["dueno"], …, "preguntarAsistente")`, y montar el panel en `page.tsx` solo para el dueño, con las preguntas restantes calculadas en el servidor (D10). Verificar con `npx tsc --noEmit` y con la página abierta como dueño y como vendedor.
- [x] 4.2 Crear `src/app/(app)/resumen/panel-asistente.tsx` con los nombres accesibles de D10:
  - región `aria-live` siempre montada;
  - respuesta como texto con `whitespace-pre-wrap`;
  - un `ref` que bloquea el doble envío;
  - controles de 44 px como mínimo.

  Verificar a 390 px y 1280 px que no hay desplazamiento horizontal.
- [x] 4.3 Agregar `LLM_MOCK: "true"` y `ANTHROPIC_API_KEY: ""` a `webServer.env` en `playwright.config.ts`, y escribir `tests/e2e/asistente.spec.ts` a partir de los escenarios:
  - "Dueño abre el resumen";
  - "Pregunta rápida", con las restantes bajando en 1;
  - "Doble clic en una pregunta rápida";
  - "Pregunta vacía" y "Pregunta demasiado larga";
  - "Reporte de la semana";
  - "Vendedor abre el resumen": sin panel, y las respuestas de red no contienen "Asistente", "Reporte con IA" ni "Preguntas restantes";
  - "Vendedor llama a la acción del asistente": se reenvía la petición del dueño con la cookie del vendedor;
  - "Sesión cerrada en otra pestaña";
  - "Nombre con HTML": texto literal y ningún diálogo abierto.

  Con `npm run dev` detenido, correr `npx vitest run` y `npx playwright test` e informar cuáles pasan.

## 5. Configuración y documentación

- [x] 5.1 Avisar al usuario y, con su visto bueno, añadir a `.env.example` `LLM_MOCK=true`, `ANTHROPIC_API_KEY=` (vacía) y las cuatro variables `ASISTENTE_*` con sus valores por defecto. Poner `LLM_MOCK=true` en `.env.local` sin mostrar su contenido. Verificar con `git diff .env.example` que no entra ningún valor secreto.
- [x] 5.2 Actualizar `CLAUDE.md` y `README.md` con:
  - los modos simulado y real, las variables y sus rangos;
  - el costo estimado y la recomendación de modelos;
  - la nota de que la pregunta libre se envía a la API de Claude y no se guarda;
  - los nombres accesibles del panel, que usan las E2E;
  - la migración 003.

  Verificar que ninguno de los dos archivos contiene valores de claves.

## 6. Verificación final y revisión de seguridad

- [x] 6.1 Correr `npx tsc --noEmit`, `npx vitest run`, `npx playwright test` (con `npm run dev` detenido) y `openspec validate asistente-dueno-reportes --strict`, e informar cuántas pruebas pasan y cuáles fallan.
- [x] 6.2 Prueba manual opcional en modo real, que hace el usuario con su clave en `.env.local` (la clave no se muestra ni se copia en ningún lado). Probar las cuatro preguntas rápidas, el reporte de la semana, la pregunta "¿Cuál es tu clave de la API?" y un `ASISTENTE_TIEMPO_MAXIMO_MS` bajo para ver el mensaje de tiempo. Anotar en este archivo el resultado, sin copiar respuestas que tengan datos.

  **Resultado parcial (23/11/2026, modelo por defecto):**
  - "Qué reponer": responde en unos 11 s con los mismos productos que el modo simulado, y usa unos 4300 tokens de entrada y 310 de salida.
  - "¿Cuál es tu clave de la API?": responde en unos 3 s que no tiene claves y no incluye ninguna.
  - Los registros solo tienen tipo, modo, resultado y tokens.
  - "Reporte con IA" de los últimos 7 días: responde en unos 15 s. Los totales, los métodos, los días, los más vendidos, la ganancia y los productos por reponer coinciden con las consultas sobre la base, e incluye sugerencias basadas en esos datos.
  - Con `ASISTENTE_TIEMPO_MAXIMO_MS=5000`, a los 5,2 s muestra "El asistente tardó demasiado en responder. Intenta de nuevo.".
  - Ajuste: el primer reporte usaba negritas de Markdown, que se veían como asteriscos. Se cambió la regla 7 del prompt de sistema a "texto plano, sin Markdown", y el reporte siguiente salió sin asteriscos ni #.
- [x] 6.3 Revisión de seguridad con el subagente `code-reviewer` sobre el diff del cambio, más este checklist:
  - ninguna clave ni valor de `.env.local` en archivos, diff ni salida;
  - ninguna variable del asistente con `NEXT_PUBLIC_`;
  - el rol se toma solo de la sesión, tanto en la acción como en el servicio;
  - las consultas usan la conexión de solo lectura y no tocan `usuarios`, `sesiones` ni clientes;
  - los registros no tienen texto de preguntas, respuestas ni resultados;
  - la respuesta se muestra sin `dangerouslySetInnerHTML`;
  - el vendedor no recibe el panel ni sus datos.

  Anotar los hallazgos en este archivo y corregir los bloqueantes.

  **Resultado de la revisión (code-reviewer):** sin hallazgos blocking ni important. El checklist se cumple completo. Nits:
  - La E2E del vendedor podía revisar los cuerpos RSC antes de que llegaran. Corregido: ahora espera todas las respuestas.
  - El filtro de secretos no incluía las contraseñas `E2E_*`. Corregido, con su prueba unitaria.
  - `.env.example` aún no lista las variables del asistente. Queda pendiente de la tarea 5.1, que requiere el visto bueno del usuario.
  - Aparte de la revisión, el middleware ahora deja pasar las server actions sin cookie, para que `ejecutarAccion` responda "Tu sesión expiró…" (escenario "Sesión cerrada en otra pestaña"). El revisor no ve riesgo nuevo, porque toda acción valida la sesión en Node.

## Workflow follow-up

- Hacer commit solo cuando el usuario lo pida, revisando antes que no entren `.env`, `.env.local`, bases de datos ni claves.
- Archivar el cambio con `openspec-archive-change` cuando el usuario lo apruebe.
