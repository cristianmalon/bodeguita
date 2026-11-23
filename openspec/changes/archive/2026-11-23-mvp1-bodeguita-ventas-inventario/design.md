# Diseño: MVP 1 de Bodeguita – ventas e inventario

## Contexto

El repositorio no tiene código todavía: solo la configuración de OpenSpec, `.env.example` y `.gitignore`. La motivación está en proposal.md (sección "Por qué") y el comportamiento esperado en las specs `acceso-por-rol`, `catalogo-productos`, `inventario`, `caja-ventas` y `resumen-diario`.

Restricciones que dan forma al diseño:

- Next.js (App Router) con TypeScript y Tailwind CSS. SQLite local en `data/`. Sin servicios externos.
- Un solo proceso de Node en local. SQLite admite un solo escritor a la vez.
- Montos en céntimos enteros. Cantidades decimales solo para productos por kg.
- Toda regla de acceso se valida en el servidor con la sesión.

## Objetivos y no objetivos

**Objetivos**

- Que el dominio (dinero, cantidades, stock, cobro) se pueda probar sin la interfaz.
- Que no exista ningún camino (página, server action o ruta) que lea o escriba datos sin pasar por la verificación de sesión y rol.
- Que la base de datos garantice por sí misma lo crítico (stock ≥ 0, unicidad de la clave de cobro), aunque falle una validación de la aplicación.

**No objetivos**

- Ser multi-proceso o multi-servidor. El diseño asume un solo proceso con SQLite local.
- Usar un ORM o un framework de autenticación de terceros.
- Lograr un diseño visual pulido. Basta una interfaz clara, usable en una tablet o laptop del mostrador.

## Decisiones

### D1. Acceso a datos: `better-sqlite3` + migraciones SQL propias

- Se usa `better-sqlite3`, que es síncrono, ofrece transacciones con `db.transaction()` y es el binding más usado.
- Las migraciones son archivos `.sql` numerados que se aplican en orden y se registran en una tabla `migraciones`.
- Pragmas en cada conexión: `foreign_keys = ON`, `journal_mode = WAL` y `busy_timeout = 5000`.
- La conexión es un singleton del módulo de servidor. Se marca como `server-only` para que nunca llegue a un bundle del cliente.
- Alternativas: Drizzle o Prisma agregan una capa y una generación de código innecesarias para cinco tablas. `node:sqlite` todavía es experimental según la versión de Node. Se descartan.

### D2. Escalas numéricas

- **Dinero**: `INTEGER` en céntimos (`precio_centimos`, `costo_centimos`, `subtotal_centimos`, `total_centimos`).
- **Cantidades**: `INTEGER` en milésimas para todos los productos (`cantidad_milesimas`, `stock_milesimas`). 1 unidad = 1000 y 0,750 kg = 750. Así la aritmética es igual para ambos tipos.
- `CHECK` en base de datos: `stock_milesimas >= 0`. Para productos por unidad, la aplicación exige múltiplos de 1000. Como la unidad vive en otra tabla, esto se valida en el dominio y se cubre con pruebas.
- **Conversión de texto a entero**: las entradas del usuario ("4,20", "0,75") se convierten con un parser de texto a entero que no pasa por `float`. Acepta coma o punto decimal, rechaza más de 2 decimales en montos y más de 3 en kg, y nunca redondea en silencio.
- **Subtotal de línea**: `(precio_centimos × cantidad_milesimas + 500) div 1000`, con aritmética entera. Los valores son positivos, así que esto equivale a redondear la mitad hacia arriba. El total es la suma de los subtotales.
- **Ganancia por línea**: `subtotal − (costo_unitario_centimos × cantidad_milesimas + 500) div 1000`.
- Rango: con precios menores a S/ 100 000 y cantidades menores a 1 000 000 milésimas, el producto cabe holgadamente en el entero seguro de JS (2^53).

### D3. Modelo de datos

```
usuarios           (id, nombre, correo UNIQUE, hash_contrasena, rol CHECK IN ('dueno','vendedor'), creado_en)
sesiones           (id, usuario_id FK, token_hash UNIQUE, expira_en, creado_en)
productos          (id, nombre, nombre_busqueda, unidad_medida CHECK IN ('unidad','kg'),
                    precio_centimos CHECK >= 0, costo_centimos CHECK >= 0,
                    stock_milesimas CHECK >= 0, stock_minimo_milesimas CHECK >= 0,
                    activo, creado_en, actualizado_en)
ventas             (id, clave_cobro UNIQUE, huella_cobro, usuario_id FK,
                    metodo_pago CHECK IN ('efectivo','yape','plin','tarjeta'),
                    total_centimos, creada_en)
venta_items        (id, venta_id FK, producto_id FK, nombre_producto, unidad_medida,
                    precio_unitario_centimos, costo_unitario_centimos,
                    cantidad_milesimas CHECK > 0, subtotal_centimos)
movimientos_stock  (id, producto_id FK, tipo CHECK IN ('inicial','venta','ajuste'),
                    delta_milesimas CHECK <> 0, motivo, venta_id FK NULL, usuario_id FK, creado_en)
```

- **Fechas**: texto ISO 8601 en UTC (`2026-11-23T14:05:00.000Z`), generado por la aplicación. Ordenar y comparar como texto funciona.
- **Stock híbrido**: `productos.stock_milesimas` es la fuente de lectura rápida. `movimientos_stock` es el historial. Ambos se escriben en la misma transacción, siempre. Una prueba verifica que el stock es igual a la suma de los deltas.
- **Copias en la venta**: `venta_items` copia nombre, unidad, precio y costo vigentes, así que la historia no cambia si se edita el producto.
- **Borrado**: los productos no se borran, se desactivan (`activo = 0`).
- **Unicidad del nombre**: entre productos activos, con un índice único parcial sobre `nombre_busqueda WHERE activo = 1`.
- **`nombre_busqueda`**: el nombre en minúsculas y sin tildes, con normalización NFD y sin marcas diacríticas. Se calcula al guardar. La búsqueda usa `LIKE '%texto%'` sobre esta columna, porque SQLite no ignora tildes de forma nativa.
- Alternativa descartada: un historial puro (stock = SUM de movimientos). Validar stock ≥ 0 exige agregar en cada venta y no permite un `CHECK` simple.

### D4. Cobro atómico y sin stock negativo

El cobro es una server action que recibe solo `{ clave_cobro, metodo_pago, lineas: [{ producto_id, cantidad_texto }] }`. Dentro de una transacción `IMMEDIATE` (toma el lock de escritura al iniciar):

1. Busca una venta con esa `clave_cobro`. Si existe y su huella coincide, la devuelve (ver D5) y termina.
2. Valida el método de pago, que el carrito no esté vacío, las cantidades según la unidad y que los productos estén activos.
3. Agrupa las líneas por `producto_id`.
4. Para cada producto: `UPDATE productos SET stock_milesimas = stock_milesimas - ? WHERE id = ? AND activo = 1 AND stock_milesimas >= ?`. Si `changes = 0`, lanza un error de stock insuficiente con el stock actual. La transacción hace rollback completo.
5. Inserta la venta, las líneas (con precio y costo leídos de la base de datos en esa misma transacción) y los movimientos de tipo `venta`.
6. Calcula el total en el servidor y lo devuelve.

- El `UPDATE` condicional evita la condición de carrera entre "leer stock" y "descontar". El `CHECK` es la última defensa.
- El mensaje de stock insuficiente usa el nombre del producto y el stock formateado según su unidad: "quedan 0,480 kg" o "quedan 2".
- Alternativa descartada: validar en el cliente o con un `SELECT` previo fuera de la transacción. Deja una ventana de carrera.

### D5. Protección contra doble envío: clave de cobro por carrito

- El cliente genera un UUID (`crypto.randomUUID()`) **al crear el carrito**, no en cada clic. Lo envía en cada intento de cobro. Tras una venta exitosa, vacía el carrito y genera una clave nueva.
- La columna `ventas.clave_cobro` es `UNIQUE`.
- `huella_cobro` es un hash SHA-256 del contenido normalizado: usuario de la sesión, método de pago y líneas agrupadas y ordenadas. Si llega la misma clave con la misma huella, se devuelve la venta existente como éxito. Si la huella es distinta, se rechaza con "Este cobro ya fue registrado con otro contenido; vuelve a armar el carrito".
- Si el cobro falla por stock, no se registra nada: la clave sigue libre y el reintento (después del ajuste del dueño) usa la misma clave.
- En la interfaz, el botón Cobrar se deshabilita mientras la acción está pendiente (`useTransition` o `useFormStatus`). Es una mejora de experiencia, no la garantía.
- Como la verificación y la inserción ocurren dentro de la misma transacción `IMMEDIATE`, dos peticiones simultáneas con la misma clave se serializan y la segunda ve la primera venta. El `UNIQUE` cubre cualquier otro caso: si salta, se relee la venta existente.
- Alternativas descartadas: deduplicar por "mismo total en N segundos" (rechaza ventas legítimas) y un token de un solo uso en la sesión (más estado sin beneficio extra).

### D6. Autenticación y sesiones propias

- **Contraseñas**: hash con `crypto.scrypt` de Node, con sal aleatoria por usuario y comparación en tiempo constante. No requiere dependencias.
- **Sesión**: token aleatorio de 32 bytes en una cookie `httpOnly`, `sameSite=lax`, `secure` en producción y `path=/`, con vencimiento de 12 horas. En la base de datos se guarda solo el HMAC-SHA256 del token con `AUTH_SECRET`. Si la base de datos se filtra, los tokens no sirven. Cerrar sesión borra la fila.
- **Verificación**: un módulo `server-only` expone `obtenerSesion()`, `requerirSesion()` y `requerirRol('dueno')`. Cada página de servidor y **cada server action** lo llama al inicio. Las server actions son endpoints POST públicos: ocultar un botón no protege nada.
- **Middleware de Next.js**: solo redirige a `/login` si no hay cookie. No toca la base de datos porque corre en el runtime edge, que no puede usar `better-sqlite3`. La decisión real siempre está en el servidor de Node.
- **Inicio de sesión**: el error es genérico ("Correo o contraseña incorrectos"). Limitar intentos queda como mejora: el MVP corre en local.
- Alternativa descartada: Auth.js/NextAuth. Su modo de credenciales sin base de datos adaptada agrega complejidad para dos roles fijos.

### D7. No filtrar costos al vendedor

- La capa de datos expone consultas separadas por audiencia: `buscarProductosParaCaja()` y `productosFrecuentesParaCaja()` (sin costo, ambas devuelven `ProductoCaja`), `listarProductosParaDueno()` (con costo), `resumenDelDia({ incluirGanancia })`.
- La ganancia se calcula y se incluye **solo** si la sesión es de dueño. Un vendedor no recibe ni siquiera `ganancia: null` ni ningún campo de costo.
- Regla de código: no se pasa a un Client Component una fila completa de la base de datos. Solo objetos construidos con los campos permitidos. Recordatorio: todo lo que se pasa como prop a un Client Component viaja serializado en el payload de RSC y se ve en el navegador.
- Una prueba E2E inspecciona las respuestas de red de la caja y del resumen con sesión de vendedor y verifica que no aparecen las claves `costo` ni `ganancia`.

### D8. Hora de Lima

- Perú no usa horario de verano, así que Lima es siempre UTC−5. El día D de Lima corresponde a `[D 05:00:00Z, D+1 05:00:00Z)`.
- Una función `rangoUtcDelDiaLima(fecha)` calcula los límites. "Hoy" se obtiene con `Intl.DateTimeFormat` y `timeZone: 'America/Lima'`. Las consultas del resumen filtran `creada_en >= inicio AND creada_en < fin`.
- Para mostrar fecha y hora se usa `Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima' })`.

### D9. Formato de montos

- `Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' })` produce punto decimal ("S/ 12.50"), que no es lo que pide el proyecto. Se usa un formateador propio y probado: "S/ " + parte entera con separador de miles de espacio + "," + 2 decimales.
- Supuesto: el separador de miles es un espacio ("S/ 1 234,56"). Cambiarlo solo afecta a esa función.

### D10. Estructura de la aplicación

```
src/
  app/
    login/                   página de inicio de sesión
    (app)/layout.tsx         requiere sesión; menú según rol
    (app)/caja/              búsqueda, carrito, cobro (vendedor y dueño)
    (app)/productos/         lista, crear/editar, ajuste, historial (solo dueño)
    (app)/resumen/           resumen del día (ganancia solo dueño)
  components/
    ui/                      componentes generados por shadcn/ui (Button, Card, Input, Table, Badge)
    mensajes.tsx, campos.ts  mensajes de error/éxito y clases compartidas de formularios
  lib/utils.ts               función cn (combinar clases)
  servidor/                  todo "server-only"
    db/                      conexión, migraciones, consultas
    auth/                    hash, sesiones, requerirRol
    dominio/                 dinero, cantidades, cobro, ajustes, resumen, fechas Lima
scripts/
  migrar.ts, sembrar.ts
data/                        bodeguita.db (ignorado por git)
```

- Las server actions viven junto a cada ruta y delegan en `servidor/dominio`.
- Pruebas unitarias con Vitest sobre `servidor/dominio`, usando una base SQLite en un archivo temporal por prueba.
- Pruebas E2E con Playwright, con los usuarios `E2E_*` del entorno.

### D11. Datos de ejemplo

- `scripts/sembrar.ts` borra y recrea la base de datos y crea:
  - Dos usuarios (dueño y vendedor) a partir de las variables `E2E_DUENO_*` y `E2E_VENDEDOR_*`. Si faltan, termina con un error claro. No hay credenciales escritas en el código.
  - 25 productos inventados con nombres claramente ficticios, por ejemplo "Arroz Inventado". Unos 6 se venden por kg y el resto por unidad. Algunos quedan con stock bajo para que se vea el resaltado.
  - Las ventas de los últimos 7 días (hora de Lima, entre las 07:00 y las 22:00) se generan con un generador pseudoaleatorio con semilla fija, para que siempre salgan iguales. Se registran **a través del mismo servicio de cobro**, así el stock, los movimientos y las copias de precio y costo quedan coherentes. Se incluyen algunos ajustes con motivo.
- Se ejecuta con `npm run db:sembrar` y avisa antes de borrar una base de datos existente.

### D12. Interfaz con shadcn/ui

- **Base:** `shadcn@4.23.0` con la plantilla "base-nova". Esta versión usa `@base-ui/react` como primitivas, el paquete `cn` (sustituye a `clsx` + `tailwind-merge`), `class-variance-authority`, `lucide-react` y `tw-animate-css`. `shadcn` queda como dependencia porque `globals.css` importa `shadcn/tailwind.css`. Solo se agregan Button, Card, Input, Table y Badge.
- **Tema:** todos los colores salen de variables en `globals.css` (`bg-primary`, `text-muted-foreground`, `border-border`…), sin colores sueltos de Tailwind fuera de `components/ui`. `--primary` conserva el verde de marca de la primera versión (emerald-700). Se agregan `--warning`, `--warning-foreground` y `--warning-muted` para el stock bajo, y `--success` y `--success-muted` para las confirmaciones.
- **Tamaño táctil:** se ajustan los componentes generados. Button mide al menos 44 px (`min-h-11`, `lg` = 48 px, `icon` = 44 px) e Input mide 44 px. Badge suma la variante `warning`.
- **Cliente y servidor:** Badge lleva `"use client"` porque usa el hook `useRender` de Base UI. Sin esa directiva, en producción falla el render de las páginas de servidor que lo usan (`a[d] is not a function`). Los enlaces con aspecto de botón usan `buttonVariants()` sobre `next/link`.
- **Método de pago:** cada opción es un `<input type="radio">` nativo, oculto visualmente dentro de su `<label>`. El radio nativo ya expone el estado marcado a las tecnologías de asistencia (equivale a `aria-checked="true"`), sin ARIA extra. El estilo usa `has-checked:` (relleno `bg-primary`) y una marca ✓, así que no depende solo del color.
- **Stock bajo:** `BadgeStockBajo` muestra el ícono `TriangleAlert` y el texto "Stock bajo" con la variante `warning`. Las filas se resaltan con `bg-warning-muted`.
- **Productos frecuentes:** `productosFrecuentesParaCaja` (D7) cuenta las ventas distintas por producto activo desde el inicio del día de Lima de hace 6 días, ordena por esa cuenta y luego por nombre, y devuelve como máximo 6. La página de la caja los pasa al componente. Si la lista está vacía, la sección no se renderiza. Cada acceso se llama "Frecuente: X" para no chocar con el nombre accesible "Agregar X" de los resultados de búsqueda.
- **Celular:** en pantallas angostas el carrito va debajo de la búsqueda y aparece una barra fija abajo con el total y un enlace "Ir al carrito". Las tablas se desplazan dentro de su tarjeta y la página no se desplaza horizontalmente a 390 px.
- **Fuente:** `init` agregó Geist con `next/font/google`. Se descarga al compilar y la app la sirve sin llamar a Google en el navegador.
- **Alternativas descartadas:** Radix UI, porque la plantilla vigente de shadcn usa Base UI y cambiarla agrega trabajo sin beneficio. Mantener Tailwind con clases sueltas, porque no da un tema único ni componentes accesibles reutilizables.

## Riesgos y compensaciones

- **[El dueño no está y falta stock por kg]**: el vendedor no puede cobrar ese producto. → Es la regla aceptada para el MVP. El mensaje dice cuánto queda y el carrito se conserva para reintentar. Queda como limitación conocida.
- **[Una server action nueva sin chequeo de rol]**: esto filtraría o permitiría cambios indebidos. → El patrón `requerirRol` va al inicio de cada acción, hay pruebas E2E con sesión de vendedor contra las acciones del dueño y la tarea de revisión de seguridad lo verifica una por una.
- **[Pasar una fila completa a un Client Component]**: filtraría el costo. → Consultas por audiencia (D7) y una prueba de red E2E.
- **[Errores de redondeo]** por usar `float` en algún punto. → Parser de texto a entero, aritmética solo con enteros y pruebas de casos borde (x,xx5 y 0,001 kg).
- **[Archivos WAL de SQLite]**: `data/bodeguita.db-wal` y `-shm` no están en `.gitignore`. → Antes de tocar `.gitignore` se avisa al usuario y se propone agregar `*.db-wal` y `*.db-shm`.
- **[Binding nativo de `better-sqlite3` en Windows]**: puede requerir compilar si no hay binario precompilado para la versión de Node. → Usar una versión LTS de Node con binario disponible y verificarlo en la primera tarea.
- **[Reloj del equipo mal configurado]**: las ventas caerían en el día equivocado. → Fuera del control de la app. La hora se toma del servidor, nunca del cliente.
- **[Alertas de `npm audit` en el CLI de shadcn]**: 4 vulnerabilidades moderadas por `shadcn` → `ts-morph` → `minimatch@10` (DoS por patrones glob). → Aceptadas: solo afectan a herramientas de desarrollo y compilación, no al código del navegador. `npm audit fix --force` bajaría a `shadcn@1.0.0`. Revisar al actualizar `shadcn`.
- **[`npm run build` mientras corre `npm run dev`]**: las dos comparten la carpeta `.next`. Compilar (incluidas las E2E) deja al servidor de desarrollo sin CSS (404 en `layout.css`). → Detener `npm run dev` antes de compilar; si ocurre, borrar `.next` y reiniciar.
- **[Compilación sin internet]**: la fuente Geist se descarga de Google al compilar. → Compilar con conexión, o cambiar a una fuente local si hiciera falta.

## Plan de migración

No aplica: es un sistema nuevo. Para reiniciar el estado local basta con borrar `data/bodeguita.db` y ejecutar las migraciones y el script de datos de ejemplo.

## Preguntas abiertas

- Qué significa exactamente `DEMO_LOGIN` en `.env.example`. Supuesto: si vale `true`, la pantalla de inicio muestra un aviso de entorno de demostración, sin mostrar credenciales. Se puede definir más adelante sin cambiar las specs.
