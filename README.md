# Bodeguita

App web para una tienda de esquina: caja, productos e inventario, y resumen del día. La base es Postgres en Supabase (solo la base: sin Supabase Auth ni su API pública) y la app se despliega en Vercel (MVP 2).

- **Caja** (vendedor y dueño):
  - Busca productos por nombre o **escanea su código de barras**. El código se escribe en el buscador y se confirma con Enter. Los productos por kg piden los kilos.
  - Arma el carrito (por unidad o por kg). El total lo calcula el servidor.
  - "Cobrar" abre una **hoja de cobro** con cliente, comprobante (Boleta o Factura; la factura exige RUC) y método de pago (Efectivo, Yape / Plin o Tarjeta).
  - "Confirmar cobro" registra la venta y descuenta el stock en una sola operación. Un doble clic registra una sola venta.
- **Clientes:** nombre y documento opcional (DNI de 8 dígitos o RUC de 11). El vendedor y el dueño los crean desde la hoja de cobro. El vendedor ve el documento enmascarado ("DNI ••••0001").
- **Productos** (solo dueño): lista con el stock bajo resaltado, alta y edición (incluido un código de barras opcional de 8 a 14 dígitos), ajuste de stock con motivo e historial de movimientos (quién y cuándo).
- **Resumen del día** (hora de Lima): total vendido, número de ventas, totales por método de pago, 5 productos más vendidos y stock bajo. La ganancia solo la ve el dueño.
- **Asistente** (solo dueño, en el resumen): preguntas rápidas (más vendidos de la semana, horas de más ventas, qué reponer, ganancia de hoy), una pregunta libre y un "Reporte con IA" del día o de la semana con sugerencias. Solo consulta la base; no cambia nada.

## Requisitos

- Node.js 22 LTS y npm 10 o superior.
- Docker Desktop abierto, para Supabase local (`npx supabase start`). Supabase CLI viene como dependencia de desarrollo.

## Instalación y configuración

```bash
npm install
cp .env.example .env.local
```

Completa `.env.local` **solo con datos inventados**:

| Variable | Uso |
|---|---|
| `DATABASE_URL` | Cadena de la app: rol `bodeguita_app`, por el pooler en modo transacción |
| `DATABASE_URL_LECTURA` | Cadena del asistente: rol `bodeguita_lectura` (solo lectura), por el pooler en modo transacción |
| `DATABASE_URL_MIGRACIONES` | Cadena directa con el rol `postgres`. Solo la usan Supabase CLI y `db:roles-locales`; no va en Vercel |
| `E2E_DATABASE_URL` / `E2E_DATABASE_URL_LECTURA` | Base de las E2E. Solo Supabase local: Playwright se niega con otro host |
| `PRUEBAS_DATABASE_URL`, `PRUEBAS_DATABASE_URL_LECTURA`, `PRUEBAS_DATABASE_URL_MIGRACIONES` | Base de las pruebas de integración (las borran). Supabase local o un proyecto de **pruebas**, nunca el real |
| `AUTH_SECRET` | Secreto aleatorio de al menos 32 caracteres, para el HMAC de las sesiones. Genera uno con `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `DEMO_LOGIN` | `true` muestra un aviso de entorno de demostración en el inicio de sesión |
| `DEMO_ACCESO_SIN_CLAVE` | `true` cambia el inicio de sesión por los botones "Entrar como dueño" y "Entrar como vendedor", **sin contraseña** (entra el primer usuario de ese rol). Solo para una demo con datos inventados; apagado por defecto |
| `NEXT_PUBLIC_APP_URL` | URL local de la app (por ejemplo `http://localhost:3000`) |
| `E2E_DUENO_EMAIL` / `E2E_DUENO_PASSWORD` | Usuario dueño que crea `db:sembrar` y que usan las pruebas E2E |
| `E2E_VENDEDOR_EMAIL` / `E2E_VENDEDOR_PASSWORD` | Usuario vendedor, igual que el anterior |
| `LLM_MOCK` | `true` hace que el asistente responda con textos fijos armados con los datos de la base, sin conectarse a ningún servicio |
| `ANTHROPIC_API_KEY` | Clave de la API de Claude para el modo real (sin `LLM_MOCK=true`). Solo la lee el servidor; nunca le pongas el prefijo `NEXT_PUBLIC_` |
| `ASISTENTE_MODELO` | Modelo del modo real. Por defecto `claude-opus-5-5` |
| `ASISTENTE_MAX_TOKENS` | Tope de tokens por respuesta, incluido el razonamiento del modelo (256 a 4096; por defecto 1500) |
| `ASISTENTE_LIMITE_DIARIO` | Preguntas y reportes por dueño y día de Lima (1 a 500; por defecto 30) |
| `ASISTENTE_TIEMPO_MAXIMO_MS` | Tiempo máximo de espera de una respuesta, en milisegundos (5000 a 120000; por defecto 30000) |

`.env.local` está fuera de git, igual que las carpetas temporales de Supabase CLI (`supabase/.temp`, `supabase/.branches`). Las cadenas de conexión y sus contraseñas **solo** van en `.env.local` y en las variables de entorno de Vercel: nunca en un archivo del repositorio.

## Base de datos

Postgres en Supabase, en el esquema `bodeguita`, que la Data API no expone. Hay tres roles:

| Rol | Para qué | Puede |
|---|---|---|
| `postgres` | Migraciones (Supabase CLI) | Todo: es dueño del esquema |
| `bodeguita_app` | La app | Leer y escribir datos. Sin cambiar tablas, sin `TRUNCATE` |
| `bodeguita_lectura` | El asistente | Solo `SELECT` sobre las columnas de sus cinco consultas, y sus transacciones son de solo lectura |

Todas las tablas tienen RLS: `anon` y `authenticated` no ven nada. La app **no migra** al arrancar: el esquema solo cambia con los archivos de `supabase/migrations`, aplicados a mano.

### En local

```bash
npx supabase start            # levanta Postgres, el pooler y la API en Docker
npx supabase status           # muestra las URL locales (DB, pooler, API)
npx supabase migration up     # aplica las migraciones pendientes
npm run db:roles-locales      # da LOGIN y contraseña a bodeguita_app y bodeguita_lectura
npm run db:sembrar            # BORRA los datos y carga datos de ejemplo (pide confirmación)
```

En `.env.local`, `DATABASE_URL_MIGRACIONES` es la cadena directa que muestra `supabase status`. `DATABASE_URL` y `DATABASE_URL_LECTURA` apuntan al pooler local (puerto `54329`) con el usuario `bodeguita_app.<tenant>` o `bodeguita_lectura.<tenant>` y una contraseña **inventada** de 16 caracteres o más. `db:roles-locales` toma esas contraseñas de las propias cadenas y las asigna a los roles. `<tenant>` es el identificador del pooler local, que muestra `supabase status`. Para empezar de cero: `npx supabase db reset` y luego `db:roles-locales` y `db:sembrar`.

`db:sembrar` se niega a correr si `DATABASE_URL` no apunta a `localhost`, `127.0.0.1` o `::1`, también con `--si`. Crea los usuarios dueño y vendedor con las variables `E2E_*`, 5 clientes inventados (documentos con ceros iniciales) y 25 productos inventados, 6 de ellos por kg y 18 con códigos de barras de prefijo 200 (uso interno, no corresponden a productos reales). También genera ventas de los últimos 7 días con una semilla fija: dos ejecuciones el mismo día dan los mismos datos. Al final verifica que el stock cuadre con los movimientos. Con `npm run db:sembrar -- --si` no pide confirmación.

### Usuarios en un proyecto remoto

`npm run db:demo` carga los mismos datos inventados en una base **vacía**, local o remota, para mostrar la app publicada. Nunca borra: si la base ya tiene productos, ventas o clientes, se niega. No crea usuarios: usa el primer dueño y el primer vendedor que existan (créalos antes con `db:crear-usuario`). Contra una base remota tarda unos 2 minutos.

`npm run db:crear-usuario` crea **un** usuario (dueño o vendedor) en la base de `DATABASE_URL`, local o remota, sin borrar nada. Pide la contraseña sin mostrarla (12 caracteres o más).

## Despliegue (Supabase + Vercel)

Usa dos proyectos de Supabase: uno de **pruebas** y el **real**. El plan gratuito solo deja elegir "Americas" y asigna la región (el real quedó en `us-east-1`). Primero todo en el de pruebas.

1. **Migraciones:** `npx supabase db push --db-url "$DATABASE_URL_MIGRACIONES"`, con la cadena directa del proyecto en tu terminal (no en un archivo). Antes de cada migración futura, respalda con `npx supabase db dump --db-url … > respaldo.sql` fuera del repositorio.
2. **Contraseñas de los roles:** en el editor SQL de Supabase, ejecuta `ALTER ROLE bodeguita_app WITH LOGIN PASSWORD '…';` y lo mismo para `bodeguita_lectura`, con contraseñas largas y aleatorias. No las guardes en ningún archivo. Después de cambiar la contraseña de un rol, el pooler puede rechazar durante unos instantes las primeras conexiones (`password authentication failed`), porque guarda en caché la anterior: reintenta y pasa.
3. **Data API:** en Project Settings → Data API, confirma que `bodeguita` **no** está en "Exposed schemas".
4. **Certificado:** descarga el certificado raíz de Supabase (Database Settings → SSL Configuration) y guárdalo como `certs/supabase-ca.crt`. Es público, no es un secreto. Sin él, la app no se conecta a la base remota.
5. **Pruebas contra el proyecto de pruebas:** pon sus cadenas en `PRUEBAS_DATABASE_URL*` (y opcionalmente `PRUEBAS_SUPABASE_URL` y `PRUEBAS_SUPABASE_ANON_KEY` para revisar la Data API) y corre `npm run test:integracion`.
6. **Dueño real:** con `DATABASE_URL` del proyecto real en tu terminal, `npm run db:crear-usuario`.
7. **Vercel:** configura `DATABASE_URL` y `DATABASE_URL_LECTURA` (pooler en modo transacción, puerto 6543, usuario `rol.<ref-del-proyecto>`), `AUTH_SECRET` y las variables del asistente. `vercel.json` fija la región `iad1` (Washington), junto a la base en `us-east-1`: cada consulta cruza la red, así que la región de Vercel debe coincidir con la de la base. `DATABASE_URL_MIGRACIONES` no va en Vercel.

## Lector de código de barras

Se usa un lector USB o Bluetooth que escribe como un teclado y termina con **Enter**, que es la configuración de fábrica de la mayoría. Con el foco en "Buscar producto", cada escaneo agrega el producto. Si un código no está registrado, el dueño ve un botón para darlo de alta con ese código ya escrito. Los lectores configurados con Tab u otro sufijo, y la lectura con la cámara del celular, no están soportados.

## Asistente

El panel "Asistente" del resumen solo aparece para el dueño, y el servidor rechaza al vendedor en cada petición. Responde con cinco consultas de solo lectura (más vendidos, ventas por hora en hora de Lima, ventas por rango, stock bajo y ganancia), que usan el rol `bodeguita_lectura`: solo puede leer productos, ventas y líneas de venta (sin datos de clientes) y cada consulta corre en una transacción de solo lectura. Las consultas nunca devuelven clientes, documentos, usuarios ni costos.

- **Modo simulado** (`LLM_MOCK=true`): respuestas fijas con los mismos datos. Lo usan las pruebas E2E.
- **Modo real**: usa la API de mensajes de Claude con un bucle propio de herramientas (como máximo 4 vueltas) y un plazo total de espera. Sin clave, el panel muestra "El asistente no está configurado". Si un valor de `ASISTENTE_*` está fuera de rango, también.
- **Costo aproximado** con `claude-opus-5-5`: unos US$ 0,05 por pregunta, o sea unos US$ 1,50 al día con el límite de 30. Para gastar menos, configura en `ASISTENTE_MODELO` un modelo más económico. Antes, confirma en la documentación de la API que acepte `output_config.effort`; si no lo acepta, el asistente responde "no está disponible".
- **Privacidad:** el texto de una pregunta libre se envía a la API de Claude para poder responderla, así que no escribas datos personales en ella. Bodeguita no guarda preguntas, respuestas ni resultados de las consultas: solo cuenta cuántas preguntas hizo cada dueño cada día (tabla `asistente_uso`). Los registros del servidor solo anotan el tipo de petición, el modo, el resultado y los tokens.
- **Ninguna respuesta incluye claves:** si el texto generado contuviera la clave de la API o `AUTH_SECRET`, el servidor lo descarta.

## Desarrollo

```bash
npm run dev           # http://localhost:3000
npm run build && npm start
```

## Pruebas

```bash
npm test                  # Vitest sobre pglite (Postgres en el proceso, sin Docker); una base nueva por prueba
npm run test:integracion  # concurrencia, permisos de roles, RLS y Data API contra Postgres real (PRUEBAS_*)
npx playwright install chromium   # solo la primera vez
npm run test:e2e          # Playwright: siembra E2E_DATABASE_URL (Supabase local), compila y levanta la app en el puerto 3100
```

## Decisiones clave

El detalle está en `openspec/changes/mvp1-bodeguita-ventas-inventario/design.md`.

- Los montos se guardan en céntimos enteros y las cantidades en milésimas (1 unidad = 1000, 0,750 kg = 750). Cada línea se redondea al céntimo con la mitad hacia arriba, y el total es la suma de las líneas.
- El stock vive en una columna, con un `CHECK >= 0`, más una tabla de movimientos. Las dos se escriben en la misma transacción.
- El cobro es idempotente: el cliente genera una clave por carrito y la base de datos la guarda como `UNIQUE`. Dos peticiones simultáneas con la misma clave quedan en serie con un candado de Postgres (`pg_advisory_xact_lock`), y la segunda recibe la misma venta.
- El descuento de stock bloquea las filas de los productos en orden de id (`FOR UPDATE`), así dos carritos con los mismos productos no se bloquean entre sí. El detalle está en `openspec/changes/migrar-a-supabase/design.md`.
- Las sesiones son propias: un token aleatorio en una cookie `httpOnly`, y en la base solo se guarda su HMAC. El rol se valida en cada página y en cada server action (`ejecutarAccion`).
- El vendedor nunca recibe costos ni ganancias: las consultas están separadas por rol.

## Estructura

```
src/app/                 páginas y server actions (login, caja, productos, resumen)
src/servidor/db/         interfaz Db, conexión pg (pool), lectura, TLS y conversión de tipos
src/servidor/auth/       contraseñas (scrypt), sesiones y roles
src/servidor/dominio/    funciones puras: dinero, cantidades, fechas de Lima, pagos
src/servidor/servicios/  productos, inventario, cobro y resumen
src/servidor/asistente/  consultas de solo lectura, modo simulado, bucle con Claude, límite y configuración
src/servidor/web/        sesión por cookie y envoltorio de server actions
scripts/                 sembrar, roles-locales y crear-usuario
supabase/migrations/     esquema, roles, permisos y RLS (SQL)
tests/unit               Vitest sobre pglite
tests/integracion        Vitest contra Postgres real
tests/e2e                Playwright
```
