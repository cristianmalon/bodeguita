# Propuesta: migrar-a-supabase

## Why

Bodeguita guarda los datos en SQLite local con `better-sqlite3`, que no sirve en Vercel: el disco de las funciones es temporal y cada instancia tendría su propia base. Para desplegar la app (MVP 2 "despliegue"), los datos tienen que vivir en una base administrada. Se elige la base Postgres de Supabase, sin usar Supabase Auth ni su API pública, y se conservan las reglas de stock, cobro idempotente, roles y costos ocultos que hoy se apoyan en la transacción `IMMEDIATE` de SQLite.

## What Changes

- **BREAKING: Postgres en lugar de SQLite.** La app usa solo Postgres (Supabase), con el driver `pg` y sin ORM. Se quitan `better-sqlite3` y la carpeta `data/` como base de la app. No hay modo SQLite en paralelo.
- **BREAKING: Base nueva y vacía.** No se migran los datos de `data/bodeguita.db`. El esquema de Postgres sale en su estado final, con lo que hoy hace la migración `002` ya incluido, y se llena con datos de ejemplo inventados.
- **Migraciones en `supabase/migrations/*.sql`**, aplicadas a mano con Supabase CLI. La app **deja de migrar al abrir la base**, y su rol de conexión no puede cambiar el esquema.
- **Tres roles de Postgres con privilegios mínimos:** uno para las migraciones (dueño del esquema), uno para la app (leer y escribir datos, sin DDL) y uno de solo lectura para el asistente, con acceso solo a las tablas y columnas que usan sus cinco consultas.
- **La base no se expone por la API pública de Supabase:** las tablas viven en un esquema propio que la Data API no publica, con RLS activo y sin permisos para `anon` ni `authenticated`.
- **Conexión por el pooler de Supabase en modo transacción**, con un pool pequeño por instancia. Las cadenas de conexión solo viven en variables de entorno.
- **Fechas en `timestamptz`.** En el límite con el código se convierten a texto ISO, así que `dominio/` no cambia. La hora de Lima se calcula con `AT TIME ZONE 'America/Lima'`.
- **Cobro y alta de cliente idempotentes también con peticiones simultáneas:** dos peticiones a la vez con la misma clave reciben la misma venta (o el mismo cliente), no un error.
- **`db:sembrar` se niega a correr contra una base remota.**
- **Registros:** de los errores de Postgres se registra solo el código. Nunca su `detail`, que trae valores como documentos de clientes.
- **Pruebas:** las unitarias corren sobre pglite (Postgres en el proceso, sin Docker). Las de concurrencia y permisos de roles corren sobre Postgres real con Supabase CLI (Docker). Las E2E usan la misma instancia local.
- **Documentación:** `openspec/config.yaml`, `CLAUDE.md` y el README pasan a describir el MVP 2 con Supabase. `.env.example` y `.gitignore` se modifican avisando antes (variables de conexión nuevas y carpetas temporales de Supabase CLI).

## Capabilities

### New Capabilities
- `despliegue`: cómo se protege y opera la base de datos de la app desplegada. La base no se expone por la API pública, las credenciales viven solo en variables de entorno, cada rol de Postgres tiene privilegios mínimos (el asistente, solo lectura), el esquema solo cambia con migraciones aplicadas a mano, la siembra no toca bases remotas y los errores de la base no filtran datos a los registros.

### Modified Capabilities
- `caja-ventas`: "Un cobro registra una sola venta" agrega el caso de dos peticiones simultáneas con la misma clave.
- `clientes`: "Crear clientes desde la caja" agrega el caso de dos altas simultáneas con la misma clave. "Datos personales fuera de los logs" agrega el caso de un documento repetido.
- `resumen-diario`: "Indicadores de ventas del día" se reemplaza por "Totales del día por método de pago", con el mismo comportamiento pero sin el escenario de las ventas antiguas con Yape y con Plin. La base nueva empieza vacía y esos valores ya no existen, y una actualización (MODIFIED) no puede quitar un escenario.

## Impact

- **Código:** `src/servidor/db/` (conexión, lectura, tipos; se elimina `migraciones.ts`), los cinco servicios, `auth/usuarios.ts`, `auth/sesiones.ts`, `asistente/consultas.ts`, `asistente/limite.ts`, `web/registro.ts`, las páginas y acciones que llaman a los servicios (todo pasa a ser asíncrono), `scripts/migrar.ts` (se elimina), `scripts/sembrar.ts` y `next.config.ts`.
- **Dependencias:** sale `better-sqlite3` y entran `pg`, `@types/pg` y `@electric-sql/pglite` (solo para desarrollo), con versiones fijas y aviso previo.
- **Pruebas:** `tests/soporte/db.ts`, los 13 archivos de `tests/unit` (pasan a ser asíncronos), una suite nueva de integración contra Postgres real y `playwright.config.ts`.
- **Configuración:** variables nuevas para las tres cadenas de conexión (app, lectura y migraciones). `AUTH_SECRET` y las del asistente siguen igual.
- **Cambio en curso `asistente-respuestas-en-voz`:** su migración `004_voz_uso` y su reserva de cupo con `IMMEDIATE` dependen de SQLite. Se ajustará después con `openspec-update-change`; este cambio no lo toca.

## Fuera de alcance

- Supabase Auth, Storage, Realtime, Edge Functions y la Data API (REST o GraphQL) para la app: solo se usa la base Postgres.
- Datos reales: la base empieza vacía y solo lleva datos de ejemplo inventados, tanto en local como en el proyecto de pruebas. Los datos de la tienda real se cargan después, desde la app.
- Migrar los datos de `data/bodeguita.db`.
- Mantener SQLite como alternativa.
- La configuración del proyecto de Vercel y del proyecto de Supabase en sus consolas (se documentan los pasos, pero no se automatizan), dominios propios y CI.
- La búsqueda por significado con pgvector: queda para el MVP 3. Este cambio solo evita cerrarle el paso.
- Fiado, compras y proveedores, cierre de caja, boletas electrónicas y varias tiendas.
- Ajustar `asistente-respuestas-en-voz`.
