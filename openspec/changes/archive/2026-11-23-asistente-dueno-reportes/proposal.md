# Propuesta: asistente-dueno-reportes

## Why

El resumen del día solo muestra lo de hoy. El dueño no tiene una forma rápida de saber qué se vendió más en la semana, a qué horas se vende más o qué conviene reponer, y para averiguarlo tendría que revisar las ventas una por una. Un asistente que consulte la base en modo de solo lectura y responda en español claro le ahorra ese trabajo. Las restricciones son estrictas: no puede inventar cifras ni exponer datos personales o claves, y el vendedor no puede usarlo.

## What Changes

- **Panel "Asistente" en Resumen del día, solo para el dueño.** Incluye:
  - preguntas rápidas: "Más vendidos de la semana", "Horas de más ventas", "Qué reponer" y "Ganancia de hoy";
  - una caja de texto libre;
  - un botón "Reporte con IA" que redacta un resumen del día o de la semana con sugerencias.
- **Herramientas de solo lectura sobre la base:** más vendidos, ventas por hora (en hora de Lima), ventas por rango de fechas, stock bajo y ganancia. El asistente responde solo con lo que devuelven estas herramientas y, si no hay datos, lo dice.
- **Validación en el servidor en cada petición:** la sesión debe ser de dueño. Al vendedor se le rechaza la petición y no se le muestra el panel.
- **Dos modos:**
  - **Simulado** (`LLM_MOCK=true`): da respuestas fijas armadas con los mismos datos de las herramientas, sin llamar a ningún servicio externo. Lo usan las pruebas.
  - **Real:** usa la API de Claude con la clave en una variable de entorno. El modelo es configurable y hay un tope de tokens por respuesta, un límite de preguntas por día y un tiempo máximo de espera. Si algo falla, muestra un mensaje claro en español.
- **Protección contra instrucciones escondidas:** los nombres de productos y clientes se tratan como datos y nunca como instrucciones. Ninguna respuesta incluye claves ni secretos.
- **Privacidad:** las preguntas y respuestas no se registran con datos personales, y no se guarda el texto de ninguna conversación.
- **Configuración nueva:** variables de entorno para el modo, la clave, el modelo, el tope de tokens, el límite diario y el tiempo máximo. Habrá que añadirlas a `.env.example`, avisando antes de modificarlo.

## Capabilities

### New Capabilities
- `asistente-dueno`: el asistente de consultas y reportes del dueño. Cubre el panel, las preguntas rápidas y libres, el reporte, las herramientas de solo lectura, el acceso solo para el dueño, los modos simulado y real con sus límites, la defensa contra instrucciones en los datos y la privacidad de lo que se pregunta.

### Modified Capabilities
- `resumen-diario`: el resumen muestra al dueño el panel "Asistente" y no se lo muestra al vendedor. Los indicadores actuales no cambian.

## Fuera de alcance

- Entrada o salida por voz.
- Escribir en la base desde el asistente: no crea, edita ni ajusta productos, stock, ventas ni clientes.
- Memoria entre conversaciones: cada pregunta se responde sola, sin historial guardado.
- Búsqueda por significado con vectores (embeddings).
- Lo que ya estaba fuera del MVP 1: fiado, compras y proveedores, cierre de caja, boletas electrónicas, varias tiendas y despliegue.

## Impact

- **Código nuevo:**
  - `src/servidor/asistente/`: herramientas de consulta, bucle con el modelo, modo simulado, límites y configuración;
  - acciones en `src/app/(app)/resumen/acciones.ts`;
  - un componente de cliente para el panel.
- **Código modificado:**
  - `src/app/(app)/resumen/page.tsx`, para montar el panel solo para el dueño;
  - `src/servidor/db/migraciones.ts`: una migración `003` con el contador diario de preguntas, sin texto de preguntas ni datos personales.
- **Dependencia nueva:** `@anthropic-ai/sdk`.
- **Configuración:** variables nuevas en `.env.local` y `.env.example` (con aviso previo). La clave nunca va a un archivo del repositorio ni al navegador.
- **Pruebas:**
  - unitarias de herramientas, límites, modo simulado y rol;
  - E2E del panel en modo simulado. La configuración de Playwright fija `LLM_MOCK=true` para no llamar a la API.
- **Documentación:** `CLAUDE.md` y `README.md`, con las variables, los modos y los nombres accesibles nuevos.
