# Tareas: asistente-respuestas-en-voz

Cada bloque dura 2 horas o menos. Las pruebas se escriben a partir de los escenarios de `specs/`, no del código: si el código no cumple un escenario, la prueba falla y se avisa. Antes de correr las E2E hay que detener `npm run dev`.

## 1. Texto hablado

- [ ] 1.1 Implementar `enPalabras` y `aTextoHablado` en `src/servidor/dominio/texto-hablado.ts` (D2). Verificar con `tests/unit/texto-hablado.test.ts`, a partir de los escenarios:
  - "Monto con miles y céntimos";
  - "Un sol y solo céntimos";
  - "Cantidades en kilos";
  - "Franja horaria y fecha";
  - además: los guiones de lista desaparecen, los nombres de productos quedan intactos, los montos negativos y el millón se leen bien, y el texto que no reconoce queda tal cual.
- [ ] 1.2 Implementar la división en segmentos de hasta 4000 caracteres (D3). Verificar con pruebas unitarias que un texto largo se divide sin cortar palabras, que el orden se conserva y que unir los segmentos devuelve el texto completo.

## 2. Firma, configuración, límite y respuesta del asistente

- [ ] 2.1 Crear `src/servidor/voz/config.ts` y `firma.ts` (D3 y D6). Verificar con pruebas unitarias:
  - los valores por defecto, y que un valor inválido deja la voz en respaldo y registra el nombre de la variable, no su valor;
  - "Texto alterado", "Firma de otro día" y una firma de otro usuario se rechazan;
  - la firma válida se acepta.
- [ ] 2.2 Agregar la migración `004_voz_uso` y la reserva atómica (D5). Verificar con pruebas unitarias "Límite agotado" (límite de 1000, ya usados 900, se piden 300: se rechaza y el conteo queda en 900) y "Nuevo día", y que la migración deja `foreign_keys` activo.
- [ ] 2.3 Hacer que `consultarAsistente` devuelva `voz: { texto, firma }[]` en modo simulado y en modo real, y actualizar el tipo de respuesta de `preguntarAsistenteAccion`. Verificar con las pruebas del asistente ya existentes (no deben cambiar sus expectativas) y con una nueva que compruebe el texto hablado y la firma.

## 3. Motor de voz y ruta

- [ ] 3.1 Avisar al usuario la versión exacta de `openai` (de al menos dos semanas) antes de instalarla, e instalarla. Crear `motor.ts`, `motor-openai.ts` y `motor-simulado.ts` (D1 y D8). Contrastar contra el SDK `audio.speech.create`, `arrayBuffer()`, `timeout`, `maxRetries`, `signal` y la opción de registro. Verificar con `npx tsc --noEmit`, con `npm audit` (informando el resultado) y con pruebas unitarias con un cliente falso: "Modelo y voz configurados", el error 5xx se traduce a falla y el tiempo vencido se traduce a tiempo.
- [ ] 3.2 Crear `src/app/(app)/resumen/voz/route.ts` con las validaciones en el orden de D4 y `registrarUsoVoz` (D9). Verificar con pruebas unitarias del manejador:
  - "Vendedor pide audio" y "Sin sesión": rechazo sin llamar al motor;
  - la firma inválida no descuenta;
  - "Sin clave configurada" y el límite agotado devuelven `respaldo`;
  - "Escuchar en modo simulado" devuelve `audio/wav`;
  - los registros no contienen el texto ("Escuchar un reporte").

## 4. Botón en el panel y E2E

- [ ] 4.1 Crear el hook `useVoz` y el botón "Escuchar"/"Detener" con el aviso "Voz generada por IA" en `panel-asistente.tsx` (D7): desbloqueo en el clic, segmentos en orden, respaldo con `speechSynthesis` y mensajes. Verificar a 390 px y 1280 px que no hay desplazamiento horizontal y que los controles miden al menos 44 px.
- [ ] 4.2 Agregar `VOZ_PROVEEDOR: "simulado"` y `OPENAI_API_KEY: ""` a `webServer.env` y escribir `tests/e2e/asistente-voz.spec.ts` a partir de los escenarios:
  - "Escuchar una respuesta", con el aviso visible y el texto visible;
  - "Detener";
  - "Sin reproducción automática";
  - "Nueva pregunta mientras suena";
  - "Doble clic en Escuchar": una sola petición;
  - "Servicio no disponible": la ruta se intercepta con `page.route` respondiendo 502, y se lee con el `speechSynthesis` sustituido;
  - "Navegador sin voz";
  - "Vendedor pide audio": se reenvía la petición con la cookie del vendedor.

  Con `npm run dev` detenido, correr `npx vitest run` y `npx playwright test` e informar cuáles pasan.

## 5. Configuración y documentación

- [ ] 5.1 Avisar al usuario y, con su visto bueno, agregar a `.env.example` `VOZ_PROVEEDOR=openai`, `OPENAI_API_KEY=` (vacía) y las variables `VOZ_*` con sus valores por defecto. Verificar con `git diff .env.example` que no entra ningún secreto.
- [ ] 5.2 Actualizar README y CLAUDE.md con:
  - los proveedores y las variables;
  - el apagado de la Speech API el 6 de enero de 2027 y el respaldo;
  - la privacidad (retención de OpenAI de hasta 30 días) y el aviso "Voz generada por IA";
  - los nombres accesibles "Escuchar"/"Detener";
  - la migración 004.

  Verificar que ninguno de los dos archivos contiene valores de claves.

## 6. Verificación final y revisión de seguridad

- [ ] 6.1 Correr `npx tsc --noEmit`, `npx vitest run`, `npx playwright test` (con `npm run dev` detenido) y `openspec validate asistente-respuestas-en-voz --strict`, e informar los resultados.
- [ ] 6.2 Prueba manual con la clave del usuario en `.env.local` (la clave no se muestra ni se copia en ningún lado):
  - escuchar "Qué reponer" y el reporte de la semana;
  - comprobar que los montos y los kilos suenan como en la spec;
  - elegir la voz entre `marin` y `cedar`;
  - anotar el tiempo y el costo aproximado.

  Probar también el respaldo quitando la clave. Anotar los resultados en este archivo, sin copiar textos con datos.
- [ ] 6.3 Revisión de seguridad con el subagente `code-reviewer` sobre el diff del cambio, más este checklist:
  - ninguna clave ni valor de `.env.local` en archivos, diff ni salida;
  - nada de `NEXT_PUBLIC_` en las variables de voz;
  - el rol se toma de la sesión en la ruta;
  - la firma se compara en tiempo constante y queda ligada al usuario y al día;
  - la ruta no acepta texto sin firma;
  - los registros no tienen texto;
  - `Cache-Control: no-store` en el audio;
  - el vendedor no recibe segmentos de voz.

  Anotar los hallazgos en este archivo y corregir los bloqueantes.

## Workflow follow-up

- Antes del 6 de enero de 2027: proponer el cambio que migra el motor a la Realtime API (`gpt-realtime-2.1-mini`) u otro proveedor, comprobando antes que lea las cifras sin reformularlas.
- Hacer commit solo cuando el usuario lo pida, revisando que no entren `.env`, `.env.local`, bases de datos ni claves.
- Archivar el cambio con `openspec-archive-change` cuando el usuario lo apruebe.
