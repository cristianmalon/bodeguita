# Tareas: migrar-a-supabase

Cada bloque dura 2 horas o menos. Las pruebas se escriben a partir de los escenarios de `specs/`, no del código: si el código no cumple un escenario, la prueba falla y se avisa. Antes de compilar o de correr las E2E hay que detener `npm run dev`. Hasta terminar el grupo 7 la app no compila: los grupos 3 a 6 se verifican con sus pruebas unitarias.

## 1. Preparación y Supabase local

- [x] 1.1 Agregar `pg`, `@types/pg` y `@electric-sql/pglite` (solo desarrollo) con versión fija, avisando antes. Verificar que `npm install` termina sin errores y que `package.json` no usa rangos `^` en esas tres dependencias.
- [x] 1.2 Ejecutar `supabase init` y configurar `supabase/config.toml` para que la Data API no exponga el esquema `bodeguita` (D3). Antes de agregar `supabase/.temp` y `supabase/.branches` a `.gitignore`, avisar. Verificar que `supabase start` levanta con Docker Desktop abierto y que `git status` no muestra archivos temporales de la CLI.
- [x] 1.3 Agregar a `.env.example`, avisando antes, las variables `DATABASE_URL`, `DATABASE_URL_LECTURA`, `DATABASE_URL_MIGRACIONES`, `E2E_DATABASE_URL`, `E2E_DATABASE_URL_LECTURA`, `PRUEBAS_DATABASE_URL`, `PRUEBAS_DATABASE_URL_LECTURA` y `PRUEBAS_DATABASE_URL_MIGRACIONES`, solo con su nombre y un comentario, sin valores (D5 y D9). Verificar que no hay ningún host, usuario ni contraseña en el archivo.

## 2. Esquema y roles en Postgres

- [x] 2.1 Escribir `supabase/migrations/<timestamp>_esquema_inicial.sql` con el esquema `bodeguita` y todas las tablas en su estado final (D2): tipos `integer`, `timestamptz`, `boolean` y `date`, las restricciones con nombre explícito, el índice único de `lower(correo)`, los `CHECK` con `~ '^[0-9]+$'`, "Cliente varios" con `id = 1` y `setval`. Verificar con `supabase db reset` que la migración aplica sin errores y que el escenario "Base nueva" de `despliegue` se cumple, con consultas a `pg_constraint` y a `bodeguita.clientes`.
- [x] 2.2 Agregar a la misma migración los roles `bodeguita_app` y `bodeguita_lectura` (`NOLOGIN`): permisos por tabla y por columna, `ALTER ROLE … SET` (`search_path`, timeouts, `default_transaction_read_only`), `REVOKE` para `public`, `anon` y `authenticated`, `ALTER DEFAULT PRIVILEGES`, RLS en todas las tablas y las políticas de D3. Verificar con `supabase db reset` y con consultas a `information_schema.role_table_grants`, `information_schema.column_privileges` y `pg_class.relrowsecurity`.
- [x] 2.3 Crear `scripts/soporte/host-local.ts` (`esHostLocal`) y el script `npm run db:roles-locales` (D8), que asigna las contraseñas locales tomándolas de `DATABASE_URL` y `DATABASE_URL_LECTURA` y se niega con un host no local. Verificar con pruebas unitarias de `esHostLocal` (`localhost`, `127.0.0.1`, `::1`, `[::1]`, un host remoto inventado como `db.ejemplo.test` y una cadena vacía) y con `psql` conectándose localmente como los dos roles.

## 3. Capa de base de datos

- [x] 3.1 Reescribir `src/servidor/db/tipos.ts` con la interfaz `Db` y `src/servidor/db/conexion.ts` con el adaptador `pg`: pool singleton, `transaccion` atada a un cliente, normalización de `int8`, `timestamptz` y `date`, TLS según el host, `pool.on("error")` que solo registra el código, y error con el nombre de la variable que falte (D1, D5 y D7). Verificar con pruebas unitarias de las funciones de normalización (un entero seguro, uno fuera de rango que lanza, una fecha a ISO UTC) y del error de una variable que falta, que no muestra ningún valor.
- [x] 3.2 Reescribir `src/servidor/db/lectura.ts`: `obtenerDbLectura()` usa su propio pool y cada consulta corre en `BEGIN READ ONLY` (D6). Eliminar `prepararLectura`, `src/servidor/db/migraciones.ts`, `scripts/migrar.ts` y el script `db:migrar`. Verificar con `grep` que no quedan referencias a ellos en `src/`, `scripts/` ni `tests/`.
- [x] 3.3 Reescribir `tests/soporte/db.ts` con el adaptador pglite (D9): roles `anon` y `authenticated` vacíos, plantilla migrada una vez desde `supabase/migrations/*.sql` y clonada en cada prueba, `crearUsuariosPrueba`, `productoPrueba` y `stockDe`, todas asíncronas. Reemplazar `tests/unit/db.test.ts` y eliminar `tests/unit/migracion-002.test.ts`. Verificar con `npx vitest run tests/unit/db.test.ts`: existen "Cliente varios" y las restricciones de stock, clave de cobro, código de barras y factura, y una base nueva por prueba no ve los datos de la anterior.

## 4. Autenticación, productos, inventario y clientes

- [x] 4.1 Pasar `src/servidor/auth/usuarios.ts` y `src/servidor/auth/sesiones.ts` a `async` con `$n`, `RETURNING id` y `lower(correo)`. Verificar con `npx vitest run tests/unit/auth.test.ts`, adaptado a `await`, incluido el inicio de sesión con el correo en mayúsculas.
- [x] 4.2 Pasar `src/servidor/servicios/productos.ts` a `async`: unicidad por `code === "23505"` y `error.constraint`, búsqueda con `LIKE … ESCAPE` y `boolean` en `activo`. Verificar con `npx vitest run tests/unit/productos.test.ts tests/unit/frecuentes.test.ts`, incluidos el nombre repetido y el código de barras repetido.
- [x] 4.3 Pasar `src/servidor/servicios/inventario.ts` a `async`: ajuste con `SELECT … FOR UPDATE` y `UPDATE` condicionado dentro de `tx`, y `productosDescuadrados` sin alias en `HAVING` (D4 y D6). Verificar con `npx vitest run tests/unit/inventario.test.ts`, incluido "Ajuste que dejaría stock negativo" con el mensaje exacto.
- [x] 4.4 Pasar `src/servidor/servicios/clientes.ts` a `async`: alta con `pg_advisory_xact_lock('alta:' || clave)` y respaldo ante `23505` sobre `clientes_clave_alta_key`, y documento repetido por `clientes_documento_key` (D4 y D7). Verificar con `npx vitest run tests/unit/clientes.test.ts`, incluidos "Doble clic en Guardar" (en serie), "Documento repetido" (el mensaje de negocio, sin el regex sobre el mensaje) y la máscara del documento para el vendedor.

## 5. Cobro y resumen

- [x] 5.1 Reescribir `cobrar` en `src/servidor/servicios/cobro.ts` según D4: candado por clave, búsqueda de la venta existente, `SELECT … FOR UPDATE` ordenado por id, `UPDATE` condicionado, `INSERT … RETURNING id`, y respaldo ante `23505` sobre `ventas_clave_cobro_key`. `cotizar` pasa a una sola lectura con `id = ANY($1)`. Verificar con `npx vitest run tests/unit/cobro.test.ts`: los 23 casos actuales, incluidos "Doble clic en Confirmar cobro" en serie, "Reutilización de la clave con otro contenido", "Mismo producto en varias líneas", factura sin RUC y el stock insuficiente con su mensaje exacto.
- [x] 5.2 Pasar `src/servidor/servicios/resumen.ts` a `async`, con alias entrecomillados y totales normalizados a `number`. Verificar con `npx vitest run tests/unit/resumen.test.ts`: "Día con ventas", "Día sin ventas", "Venta de la noche", "Venta de la madrugada" y que el vendedor no recibe `gananciaCentimos`. Quitar la prueba de ventas antiguas con Yape y con Plin, según el delta de `resumen-diario`.

## 6. Asistente

- [x] 6.1 Pasar `src/servidor/asistente/consultas.ts` a `async`, con `extract(hour FROM creada_en AT TIME ZONE 'America/Lima')` y `to_char(… AT TIME ZONE 'America/Lima', 'YYYY-MM-DD')` (D6). Verificar con `npx vitest run tests/unit/asistente-consultas.test.ts`: la venta de las 21:30 de Lima cae en la franja de 21:00 y en su día de Lima, y ninguna consulta devuelve clientes, documentos, usuarios ni costos de productos.
- [x] 6.2 Pasar `src/servidor/asistente/limite.ts` a la sentencia única con `RETURNING preguntas`, y `servicio.ts`, `simulado.ts` y `real.ts` a `await`. Verificar con `npx vitest run tests/unit/asistente-servicio.test.ts tests/unit/asistente-real.test.ts`, incluidos "Límite alcanzado", "Nuevo día" y que los registros no contienen el texto de la pregunta.

## 7. Next.js

- [x] 7.1 Agregar `await` en las páginas y acciones de `src/app/`, y crear `cargarPagina(fn)` en `src/servidor/web/` para las cargas de datos de las páginas (D7). Verificar con una prueba unitaria de que `registrarErrorInesperado` y `cargarPagina`, ante un error con `code: "23505"` y un `detail` con "00000001", registran el código y no registran "00000001" ni el `detail`. Luego, `npx tsc --noEmit` sin errores.
- [x] 7.2 Quitar `better-sqlite3` y `@types/better-sqlite3` de `package.json` (avisando antes) y `serverExternalPackages` de `next.config.ts`. Verificar que `grep -ri "better-sqlite3\|sqlite" src scripts tests next.config.ts` no encuentra nada y que `npm test` y `npm run build` pasan.

## 8. Scripts de datos

- [x] 8.1 Reescribir `scripts/sembrar.ts`: protección `esHostLocal` antes de conectarse, también con `--si`; borrado con `DELETE` en orden de claves foráneas, conservando "Cliente varios"; y los mismos datos inventados (D8). Verificar con una prueba unitaria del escenario "Siembra contra una base remota" (con un host inventado: el mensaje exacto y sin intento de conexión) y con `npm run db:sembrar -- --si` contra Supabase local, con el escenario "Siembra local".
- [ ] 8.2 Crear `scripts/crear-usuario.ts` y `npm run db:crear-usuario`: pide los datos, lee la contraseña sin eco, valida el rol y crea un usuario sin borrar nada (D8). Verificar contra Supabase local que el usuario creado puede iniciar sesión, y que la contraseña no aparece en la terminal ni en el historial.

## 9. Pruebas de integración contra Postgres real

- [x] 9.1 Crear `vitest.integracion.config.mts`, `tests/integracion/soporte.ts` (conexiones con las variables `PRUEBAS_*`, que se niegan a correr si faltan o si coinciden con `DATABASE_URL`, y limpieza con `DELETE`) y el script `npm run test:integracion` (D9). Verificar que sin las variables termina con un mensaje claro y que con Supabase local corre una prueba vacía.
- [x] 9.2 Escribir `tests/integracion/concurrencia.test.ts`: "Dos peticiones simultáneas del mismo cobro" (una venta, stock 8, misma venta para las dos), "Dos ventas simultáneas del último producto", "Dos altas simultáneas del mismo envío", dos ajustes simultáneos que juntos dejarían el stock en negativo, y `productosDescuadrados()` vacío al final de cada prueba. Verificar con `npm run test:integracion` contra Supabase local.
- [x] 9.3 Escribir `tests/integracion/permisos.test.ts`, con los escenarios de `despliegue`:
  - "La app intenta cambiar el esquema";
  - "Escritura con el rol de lectura";
  - "Datos de clientes con el rol de lectura";
  - "Consultas del asistente con datos";
  - "Tabla nueva" (RLS activo y sin permisos para `anon` ni `authenticated` en todas las tablas de `bodeguita`);
  - "Lectura con la clave pública" y "Escritura con la clave pública", contra la Data API local, con la clave leída de `supabase status -o env` en tiempo de ejecución.

  Verificar con `npm run test:integracion` contra Supabase local.
- [x] 9.4 Con Docker o sin él, crear un proyecto Supabase **de pruebas** en `sa-east-1`, separado del real. Aplicar la migración con `supabase db push --db-url`, asignar las contraseñas de los roles en el editor SQL y correr `npm run test:integracion` contra él por el pooler en modo transacción, con un caso extra que revise `SHOW search_path` y `SHOW default_transaction_read_only` a través del pooler (riesgos de D3 y D5). Verificar que todo pasa. Si un rol propio no puede conectarse por el pooler, detenerse y avisar antes de seguir.

## 10. E2E

- [x] 10.1 Actualizar `playwright.config.ts`: siembra y servidor con `E2E_DATABASE_URL` y `E2E_DATABASE_URL_LECTURA`, con negativa si el host no es local; `LLM_MOCK=true` y sin clave, como hoy. Verificar con `npm run test:e2e` contra Supabase local: pasan las 11 especificaciones, incluida la que revisa que las respuestas de red no traen costos ni documentos completos al vendedor.

## 11. Despliegue y documentación

- [x] 11.1 Agregar `certs/supabase-ca.crt` (certificado raíz público de Supabase, descargado de su consola) y usarlo en `ssl.ca` cuando el host no es local; agregar `vercel.json` con `regions: ["gru1"]` (D5). Verificar con el proyecto de pruebas que la conexión verifica el certificado (`rejectUnauthorized` sin desactivar) y que falla con un CA inventado.
- [x] 11.2 Verificar el escenario "Código del navegador": después de `npm run build`, buscar en `.next/static` el nombre de host del proyecto de pruebas, `postgres://`, `postgresql://` y los nombres `DATABASE_URL`, y confirmar que no aparece ninguno.
- [ ] 11.3 Actualizar `openspec/config.yaml` (stack con Postgres en Supabase; despliegue en Vercel como MVP 2), `CLAUDE.md` (comandos, capas de `db/`, invariantes de concurrencia de D4, roles, pruebas en tres niveles y la regla de usar `tx` dentro de `transaccion`) y el README (Supabase CLI local, `db:roles-locales`, `db:crear-usuario`, los pasos del Migration Plan sin valores reales). Verificar siguiendo el README desde cero en local: `supabase start`, migración, roles, siembra, `npm run dev` e inicio de sesión.

## 12. Revisión de seguridad

- [x] 12.1 Revisar el diff completo (por ejemplo, con el agente `code-reviewer`), con estos puntos:
  - **RLS:** todas las tablas de `bodeguita` tienen RLS activo; las únicas políticas son las de `bodeguita_app` y `bodeguita_lectura`; `anon`, `authenticated` y `service_role` no tienen permisos sobre el esquema ni sobre sus tablas; `bodeguita` no está en los esquemas expuestos de la Data API (`supabase/config.toml` y la consola del proyecto de pruebas);
  - **rol de solo lectura:** `bodeguita_lectura` solo tiene `SELECT` sobre las columnas de las cinco consultas, nada sobre `clientes`, `usuarios`, `sesiones`, `asistente_uso` ni `ventas.cliente_*`, tiene `default_transaction_read_only = on` y `obtenerDbLectura()` corre cada consulta en `BEGIN READ ONLY`; ningún otro código usa esa conexión para escribir;
  - **secretos en archivos:** buscar con `git grep` en todo el repositorio (incluidos `supabase/`, `scripts/`, `tests/` y `openspec/`) `postgres://`, `postgresql://`, `password`, `PASSWORD`, `sk-ant-`, `service_role` y nombres de host de Supabase; confirmar que `.env.local`, `supabase/.temp` y `supabase/.branches` no están versionados, que las migraciones crean los roles sin contraseña y que `.next/static` no contiene cadenas de conexión;
  - no hay datos reales en archivos ni en la salida de pruebas;
  - todo SQL usa parámetros `$n`;
  - dentro de cada `transaccion` solo se usa `tx` (revisar con `grep` en `src/servidor/servicios/`);
  - ningún registro incluye `message`, `detail` ni parámetros de errores de `pg`;
  - `ProductoCaja`, `ClienteCaja` y el resumen del vendedor siguen sin costos ni documentos completos;
  - los scripts destructivos se niegan con hosts remotos;
  - `.gitignore` y `.env.example` solo cambiaron con aviso.

  Corregir los hallazgos bloqueantes y verificar que `npm test`, `npm run test:integracion` y `npm run test:e2e` pasan después de corregir.

## Workflow follow-up

- Crear el proyecto real de Supabase en `sa-east-1`, aplicar la migración, asignar las contraseñas de los roles, crear el dueño con `npm run db:crear-usuario`, configurar las variables en Vercel y desplegar. Lo hace el usuario, siguiendo el README.
- Archivar el cambio con `openspec-archive-change` para crear `openspec/specs/despliegue/spec.md` y sincronizar `caja-ventas`, `clientes` y `resumen-diario`.
- Ajustar `asistente-respuestas-en-voz` con `openspec-update-change`, según D10: migración `.sql` para `voz_uso`, reserva con una sola sentencia y quitar el respaldo de `data/bodeguita.db`.
