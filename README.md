# Bodeguita

App web para una tienda de esquina: caja, productos e inventario, y resumen del día. Es el MVP 1 y corre solo en local con SQLite.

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

- Node.js 22 LTS. `better-sqlite3` usa un binario precompilado para esta versión.
- npm 10 o superior.

## Instalación y configuración

```bash
npm install
cp .env.example .env.local
```

Completa `.env.local` **solo con datos inventados**:

| Variable | Uso |
|---|---|
| `DATABASE_URL` | Ruta del archivo SQLite, por ejemplo `data/bodeguita.db` |
| `AUTH_SECRET` | Secreto aleatorio de al menos 32 caracteres, para el HMAC de las sesiones. Genera uno con `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `DEMO_LOGIN` | `true` muestra un aviso de entorno de demostración en el inicio de sesión |
| `NEXT_PUBLIC_APP_URL` | URL local de la app (por ejemplo `http://localhost:3000`) |
| `E2E_DUENO_EMAIL` / `E2E_DUENO_PASSWORD` | Usuario dueño que crea `db:sembrar` y que usan las pruebas E2E |
| `E2E_VENDEDOR_EMAIL` / `E2E_VENDEDOR_PASSWORD` | Usuario vendedor, igual que el anterior |
| `LLM_MOCK` | `true` hace que el asistente responda con textos fijos armados con los datos de la base, sin conectarse a ningún servicio |
| `ANTHROPIC_API_KEY` | Clave de la API de Claude para el modo real (sin `LLM_MOCK=true`). Solo la lee el servidor; nunca le pongas el prefijo `NEXT_PUBLIC_` |
| `ASISTENTE_MODELO` | Modelo del modo real. Por defecto `claude-opus-5-5` |
| `ASISTENTE_MAX_TOKENS` | Tope de tokens por respuesta, incluido el razonamiento del modelo (256 a 4096; por defecto 1500) |
| `ASISTENTE_LIMITE_DIARIO` | Preguntas y reportes por dueño y día de Lima (1 a 500; por defecto 30) |
| `ASISTENTE_TIEMPO_MAXIMO_MS` | Tiempo máximo de espera de una respuesta, en milisegundos (5000 a 120000; por defecto 30000) |

`.env.local` y la carpeta de bases de datos (`*.db`, `*.db-wal`, `*.db-shm`) están fuera de git.

## Base de datos

```bash
npm run db:migrar     # crea o actualiza las tablas (la app también migra al arrancar)
npm run db:sembrar    # BORRA la base y carga datos de ejemplo (pide confirmación)
```

**Antes de actualizar la app con migraciones nuevas, respalda tu base.** Detén `npm run dev` y copia el archivo con su respaldo de SQLite (incluye lo que está en el archivo `-wal`):

```bash
node -e "const D=require('better-sqlite3');new D('data/bodeguita.db',{readonly:true}).backup('data/bodeguita.respaldo.db').then(()=>console.log('ok'))"
```

Para volver atrás, restaura la copia sobre `data/bodeguita.db` y borra `data/bodeguita.db-wal` y `data/bodeguita.db-shm`.

`db:sembrar` crea los usuarios dueño y vendedor con las variables `E2E_*`, 5 clientes inventados (documentos con ceros iniciales) y 25 productos inventados, 6 de ellos por kg y 18 con códigos de barras de prefijo 200 (uso interno, no corresponden a productos reales). También genera ventas de los últimos 7 días con una semilla fija: dos ejecuciones el mismo día dan los mismos datos. Al final verifica que el stock cuadre con los movimientos. Con `npm run db:sembrar -- --si` no pide confirmación.

## Lector de código de barras

Se usa un lector USB o Bluetooth que escribe como un teclado y termina con **Enter**, que es la configuración de fábrica de la mayoría. Con el foco en "Buscar producto", cada escaneo agrega el producto. Si un código no está registrado, el dueño ve un botón para darlo de alta con ese código ya escrito. Los lectores configurados con Tab u otro sufijo, y la lectura con la cámara del celular, no están soportados.

## Asistente

El panel "Asistente" del resumen solo aparece para el dueño, y el servidor rechaza al vendedor en cada petición. Responde con cinco consultas de solo lectura (más vendidos, ventas por hora en hora de Lima, ventas por rango, stock bajo y ganancia), que usan una conexión SQLite abierta en modo de solo lectura. Las consultas nunca devuelven clientes, documentos, usuarios ni costos.

- **Modo simulado** (`LLM_MOCK=true`): respuestas fijas con los mismos datos. Lo usan las pruebas E2E.
- **Modo real**: usa la API de mensajes de Claude con un bucle propio de herramientas (como máximo 4 vueltas) y un plazo total de espera. Sin clave, el panel muestra "El asistente no está configurado". Si un valor de `ASISTENTE_*` está fuera de rango, también.
- **Costo aproximado** con `claude-opus-5-5`: unos US$ 0,05 por pregunta, o sea unos US$ 1,50 al día con el límite de 30. Para gastar menos, configura en `ASISTENTE_MODELO` un modelo más económico. Antes, confirma en la documentación de la API que acepte `output_config.effort`; si no lo acepta, el asistente responde "no está disponible".
- **Privacidad:** el texto de una pregunta libre se envía a la API de Claude para poder responderla, así que no escribas datos personales en ella. Bodeguita no guarda preguntas, respuestas ni resultados de las consultas: solo cuenta cuántas preguntas hizo cada dueño cada día (tabla `asistente_uso`, migración 003). Los registros del servidor solo anotan el tipo de petición, el modo, el resultado y los tokens.
- **Ninguna respuesta incluye claves:** si el texto generado contuviera la clave de la API o `AUTH_SECRET`, el servidor lo descarta.

## Desarrollo

```bash
npm run dev           # http://localhost:3000
npm run build && npm start
```

## Pruebas

```bash
npm test              # Vitest: dominio, servicios y base de datos (bases temporales)
npx playwright install chromium   # solo la primera vez
npm run test:e2e      # Playwright: siembra data/e2e.db, compila y levanta la app en el puerto 3100
```

## Decisiones clave

El detalle está en `openspec/changes/mvp1-bodeguita-ventas-inventario/design.md`.

- Los montos se guardan en céntimos enteros y las cantidades en milésimas (1 unidad = 1000, 0,750 kg = 750). Cada línea se redondea al céntimo con la mitad hacia arriba, y el total es la suma de las líneas.
- El stock vive en una columna, con un `CHECK >= 0`, más una tabla de movimientos. Las dos se escriben en la misma transacción.
- El cobro es idempotente: el cliente genera una clave por carrito y la base de datos la guarda como `UNIQUE`.
- Las sesiones son propias: un token aleatorio en una cookie `httpOnly`, y en la base solo se guarda su HMAC. El rol se valida en cada página y en cada server action (`ejecutarAccion`).
- El vendedor nunca recibe costos ni ganancias: las consultas están separadas por rol.

## Estructura

```
src/app/                 páginas y server actions (login, caja, productos, resumen)
src/servidor/db/         conexión SQLite y migraciones
src/servidor/auth/       contraseñas (scrypt), sesiones y roles
src/servidor/dominio/    funciones puras: dinero, cantidades, fechas de Lima, pagos
src/servidor/servicios/  productos, inventario, cobro y resumen
src/servidor/asistente/  consultas de solo lectura, modo simulado, bucle con Claude, límite y configuración
src/servidor/web/        sesión por cookie y envoltorio de server actions
scripts/                 migrar y sembrar
tests/unit, tests/e2e    Vitest y Playwright
```
