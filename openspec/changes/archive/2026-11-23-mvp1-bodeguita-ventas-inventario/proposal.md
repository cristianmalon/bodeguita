# Propuesta: MVP 1 de Bodeguita – ventas e inventario

## Por qué

La tienda de esquina lleva hoy las ventas y el stock a mano: no sabe cuánto vendió en el día, se queda sin productos sin darse cuenta y no puede separar lo que hace el vendedor de lo que decide el dueño. El MVP 1 resuelve lo mínimo para operar la caja del día a día con datos confiables: vender sin vender de más, controlar el inventario y ver un resumen del día.

## Qué cambia

- **Acceso por rol**: inicio de sesión con dos roles (dueño y vendedor). Todos los permisos se validan en el servidor con la sesión y nunca con datos que envía el cliente.
- **Caja (vendedor y dueño)**: buscar un producto, armar un carrito con cantidades (enteras para productos por unidad y con hasta 3 decimales para productos por kg) y ver el total que calcula el servidor. También se elige el método de pago y se cobra con el botón **Cobrar**. El cobro registra la venta y descuenta el stock en una sola operación atómica. Un doble clic o un reintento registra una sola venta. El método elegido se anuncia como marcado y se distingue no solo por el color. Arriba de la búsqueda aparecen hasta 6 productos **frecuentes**: los vendidos en más ventas de los últimos 7 días de Lima, sin costo. Si no hubo ventas recientes, la sección no se muestra.
- **Stock estricto**: no se vende más que el stock disponible, ni siquiera en productos por kg. Si falta stock, se rechaza toda la venta con el mensaje "No hay stock suficiente de X: quedan N" y el dueño corrige el stock con un ajuste con motivo.
- **Productos (solo dueño)**: lista con el stock bajo resaltado con la etiqueta "Stock bajo" (texto, ícono y color). También permite crear y editar productos (nombre, unidad de medida, precio, costo y stock mínimo) y ajustar el stock con motivo, guardando quién lo hizo y cuándo.
- **Resumen del día**: total vendido, número de ventas, totales por método de pago, los 5 productos más vendidos y los productos con stock bajo. La ganancia solo la ve el dueño. El día se calcula con la hora de Lima (UTC−5) y las fechas se guardan en UTC.
- **Datos de ejemplo**: un script de carga con 25 productos inventados y ventas inventadas de los últimos 7 días, coherentes con el stock.
- **Interfaz**: componentes de shadcn/ui (Button, Card, Input, Table, Badge) con un tema único que conserva el verde de marca, controles de al menos 44 px y diseño usable en celular.

## Capacidades

### Capacidades nuevas

- `acceso-por-rol`: inicio y cierre de sesión, y qué puede ver y hacer cada rol, validado en el servidor.
- `catalogo-productos`: alta, edición, búsqueda y listado de productos, con precios en céntimos y unidad de medida (unidad o kg).
- `inventario`: stock actual, ajustes con motivo y trazabilidad (quién y cuándo), y detección de stock bajo.
- `caja-ventas`: carrito, cálculo del total en el servidor, métodos de pago, cobro atómico con descuento de stock, protección contra doble envío y bloqueo por stock insuficiente.
- `resumen-diario`: indicadores del día según la hora de Lima, con la ganancia visible solo para el dueño.

### Capacidades modificadas

Ninguna. Es la primera versión del sistema y no hay specs previas.

## Fuera de alcance

Sacado del contexto del proyecto:

- Fiado (ventas a crédito).
- Compras y proveedores.
- Cierre de caja (incluye arqueo y redondeo en efectivo).
- Asistente de IA.
- Código de barras.
- Boletas electrónicas.
- Varias tiendas.
- Despliegue (el MVP 1 corre solo en local con SQLite en `data/`).

Además, para este cambio:

- Anulación, devolución o edición de ventas ya registradas.
- Gestión de usuarios desde la app: los usuarios dueño y vendedor se crean con el script de datos de ejemplo.
- Cálculo de vuelto y redondeo del total para pagos en efectivo: se guarda el total exacto.
- Resumen de días anteriores o reportes por rango de fechas: solo se muestra el día actual.

## Impacto

- Proyecto nuevo: se crea la app Next.js (App Router, TypeScript, Tailwind CSS) desde cero.
- Nueva base de datos SQLite local en `data/`, con migraciones y un script de datos de ejemplo.
- Variables de entorno que ya están en `.env.example`: `DATABASE_URL`, `AUTH_SECRET`, `DEMO_LOGIN` y las de usuarios E2E. No se agregan variables nuevas.
- `.gitignore` ignora `*.db`, pero no los archivos `-wal` y `-shm` que SQLite crea en modo WAL. Habrá que avisar al usuario antes de tocar `.gitignore`.
- Pruebas: unitarias para el dominio (montos, cantidades, stock, idempotencia) y de extremo a extremo con un usuario de cada rol.
- Dependencias de interfaz: `shadcn`, `@base-ui/react`, `cn`, `class-variance-authority`, `lucide-react` y `tw-animate-css`. La fuente Geist se descarga al compilar mediante `next/font/google`.
