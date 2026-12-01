/**
 * Datos de ejemplo INVENTADOS: 2 usuarios, 25 productos y ventas de los últimos 7 días (hora de Lima).
 * Las ventas se registran con el mismo servicio de cobro que usa la caja, así que el stock,
 * los movimientos y las copias de precio y costo quedan coherentes.
 *
 * Solo corre contra una base LOCAL (Supabase CLI): con cualquier otro host termina con error antes
 * de conectarse, también con --si (design D8). Borra los datos con DELETE (el rol de la app no tiene
 * TRUNCATE) y conserva "Cliente varios". El esquema lo crean las migraciones, no este script.
 *
 * Uso: npm run db:sembrar            (pide confirmación si la base tiene datos)
 *      npm run db:sembrar -- --si    (no pregunta; útil para pruebas)
 */
import readline from "node:readline/promises";
import { crearDbPg, crearPool, type Db } from "../src/servidor/db/conexion";
import { BORRADO_EN_ORDEN, motivoParaNoSembrar } from "./soporte/siembra";
import { crearUsuario, type Usuario } from "../src/servidor/auth/usuarios";
import { crearProducto } from "../src/servidor/servicios/productos";
import { crearCliente } from "../src/servidor/servicios/clientes";
import { ajustarStock, productosDescuadrados } from "../src/servidor/servicios/inventario";
import { cobrar } from "../src/servidor/servicios/cobro";
import { resumenDelDia } from "../src/servidor/servicios/resumen";
import { ErrorNegocio, ErrorStockInsuficiente } from "../src/servidor/dominio/errores";
import { fechaLima, instanteDesdeHoraLima, sumarDias } from "../src/servidor/dominio/fechas";
import { formatearSoles } from "../src/servidor/dominio/dinero";
import type { MetodoPago } from "../src/servidor/dominio/pagos";
import { ID_CLIENTE_VARIOS } from "../src/servidor/dominio/documentos";

type Semilla = { nombre: string; unidad: "unidad" | "kg"; precio: string; costo: string; minimo: string; inicial: string };

// Nombres claramente ficticios. Precios orientativos en soles.
const PRODUCTOS: Semilla[] = [
  { nombre: "Gaseosa Inventada 500 ml", unidad: "unidad", precio: "2,50", costo: "1,80", minimo: "6", inicial: "48" },
  { nombre: "Agua Inventada 625 ml", unidad: "unidad", precio: "1,50", costo: "0,90", minimo: "6", inicial: "40" },
  { nombre: "Leche Inventada 400 g", unidad: "unidad", precio: "4,20", costo: "3,40", minimo: "6", inicial: "30" },
  { nombre: "Pan de Molde Inventado", unidad: "unidad", precio: "7,90", costo: "6,20", minimo: "3", inicial: "12" },
  { nombre: "Galletas Inventadas de Soda", unidad: "unidad", precio: "0,80", costo: "0,55", minimo: "10", inicial: "60" },
  { nombre: "Fideos Inventados 500 g", unidad: "unidad", precio: "3,20", costo: "2,40", minimo: "5", inicial: "24" },
  { nombre: "Aceite Inventado 1 L", unidad: "unidad", precio: "9,50", costo: "7,80", minimo: "5", inicial: "9" },
  { nombre: "Atún Inventado 170 g", unidad: "unidad", precio: "5,80", costo: "4,50", minimo: "5", inicial: "18" },
  { nombre: "Jabón Inventado", unidad: "unidad", precio: "3,50", costo: "2,40", minimo: "4", inicial: "15" },
  { nombre: "Papel Higiénico Inventado x4", unidad: "unidad", precio: "6,90", costo: "5,20", minimo: "4", inicial: "12" },
  { nombre: "Detergente Inventado 500 g", unidad: "unidad", precio: "6,50", costo: "5,10", minimo: "3", inicial: "8" },
  { nombre: "Huevo Inventado", unidad: "unidad", precio: "0,60", costo: "0,45", minimo: "30", inicial: "150" },
  { nombre: "Yogur Inventado 1 L", unidad: "unidad", precio: "7,20", costo: "5,60", minimo: "4", inicial: "10" },
  { nombre: "Chocolate Inventado", unidad: "unidad", precio: "2,00", costo: "1,40", minimo: "8", inicial: "30" },
  { nombre: "Cerveza Inventada 620 ml", unidad: "unidad", precio: "7,50", costo: "5,90", minimo: "12", inicial: "36" },
  { nombre: "Fósforos Inventados", unidad: "unidad", precio: "0,50", costo: "0,30", minimo: "10", inicial: "25" },
  { nombre: "Mantequilla Inventada 200 g", unidad: "unidad", precio: "8,90", costo: "7,10", minimo: "3", inicial: "5" },
  { nombre: "Café Inventado 50 g", unidad: "unidad", precio: "6,40", costo: "4,90", minimo: "3", inicial: "8" },
  { nombre: "Sal Inventada 1 kg", unidad: "unidad", precio: "1,80", costo: "1,10", minimo: "4", inicial: "14" },
  { nombre: "Arroz Inventado", unidad: "kg", precio: "4,20", costo: "3,30", minimo: "10", inicial: "50" },
  { nombre: "Azúcar Inventada", unidad: "kg", precio: "4,00", costo: "3,20", minimo: "8", inicial: "40" },
  { nombre: "Pollo Inventado", unidad: "kg", precio: "11,90", costo: "9,20", minimo: "3", inicial: "14" },
  { nombre: "Papa Inventada", unidad: "kg", precio: "2,80", costo: "1,90", minimo: "5", inicial: "30" },
  { nombre: "Cebolla Inventada", unidad: "kg", precio: "3,20", costo: "2,10", minimo: "3", inicial: "15" },
  { nombre: "Limón Inventado", unidad: "kg", precio: "5,50", costo: "3,90", minimo: "2", inicial: "4" },
];

/**
 * Códigos de barras INVENTADOS con prefijo GS1 200 (uso interno de cada tienda, no son productos reales).
 * El número indica el orden: 1 → 2000000000015, 2 → 2000000000022… (con dígito de control EAN-13).
 * Algunos productos quedan sin código para seguir probando la búsqueda por nombre.
 */
const CODIGOS: Record<string, number> = {
  "Gaseosa Inventada 500 ml": 1,
  "Pollo Inventado": 2,
  "Agua Inventada 625 ml": 3,
  "Leche Inventada 400 g": 4,
  "Pan de Molde Inventado": 5,
  "Galletas Inventadas de Soda": 6,
  "Fideos Inventados 500 g": 7,
  "Aceite Inventado 1 L": 8,
  "Atún Inventado 170 g": 9,
  "Jabón Inventado": 10,
  "Papel Higiénico Inventado x4": 11,
  "Detergente Inventado 500 g": 12,
  "Yogur Inventado 1 L": 13,
  "Chocolate Inventado": 14,
  "Cerveza Inventada 620 ml": 15,
  "Café Inventado 50 g": 16,
  "Arroz Inventado": 17,
  "Azúcar Inventada": 18,
};

function codigoEan13(numero: number): string {
  const base = `200${String(numero).padStart(9, "0")}`;
  const suma = [...base].reduce((total, d, i) => total + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return `${base}${(10 - (suma % 10)) % 10}`;
}

/** Clientes INVENTADOS con documentos claramente ficticios (ceros iniciales). */
const CLIENTES = [
  { nombre: "Rosa Inventada", documento: "00000001" },
  { nombre: "Luis Inventado", documento: "00000002" },
  { nombre: "Carmen Inventada", documento: "00000003" },
  { nombre: "Bodega Inventada SAC", documento: "20000000001" },
  { nombre: "Restaurante Inventado EIRL", documento: "20000000002" },
];

/** Productos que no se reponen, para que el resumen muestre stock bajo. */
const SIN_REPOSICION = new Set(["Aceite Inventado 1 L", "Mantequilla Inventada 200 g", "Limón Inventado", "Detergente Inventado 500 g"]);

/** Generador pseudoaleatorio con semilla fija (mulberry32): mismas ventas en cada ejecución. */
function generador(semilla: number) {
  let estado = semilla >>> 0;
  const siguiente = () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    siguiente,
    entero: (min: number, max: number) => min + Math.floor(siguiente() * (max - min + 1)),
    elegir: <T>(lista: readonly T[]) => lista[Math.floor(siguiente() * lista.length)],
  };
}

function variable(nombre: string): string {
  const valor = process.env[nombre]?.trim();
  if (!valor) {
    console.error(`Falta la variable ${nombre}. Copia .env.example como .env.local y complétala con datos inventados.`);
    process.exit(1);
  }
  return valor;
}

async function confirmarBorrado(db: Db): Promise<boolean> {
  const fila = await db.una<{ n: number }>("SELECT (SELECT COUNT(*) FROM usuarios) + (SELECT COUNT(*) FROM productos) AS n");
  if (fila?.n === 0 || process.argv.includes("--si")) return true;
  if (!process.stdin.isTTY) {
    console.error("La base local ya tiene datos. Ejecuta con --si para reemplazarlos.");
    return false;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const respuesta = await rl.question("Se borrarán todos los datos de la base local. ¿Continuar? (s/N) ");
  rl.close();
  return /^s(i|í)?$/i.test(respuesta.trim());
}

async function main() {
  const credenciales = {
    duenoCorreo: variable("E2E_DUENO_EMAIL"),
    duenoClave: variable("E2E_DUENO_PASSWORD"),
    vendedorCorreo: variable("E2E_VENDEDOR_EMAIL"),
    vendedorClave: variable("E2E_VENDEDOR_PASSWORD"),
  };
  const cadena = process.env.DATABASE_URL?.trim();
  const motivo = motivoParaNoSembrar(cadena);
  if (motivo) {
    console.error(motivo);
    process.exit(1);
  }
  const pool = crearPool(cadena!, { max: 1 });
  const db = crearDbPg(pool);
  if (!(await confirmarBorrado(db))) {
    await pool.end();
    console.log("Cancelado. No se modificó nada.");
    process.exit(1);
  }
  await db.transaccion(async (tx) => {
    for (const sentencia of BORRADO_EN_ORDEN) await tx.ejecutar(sentencia);
  });

  const azar = generador(20261123);
  const ahora = new Date();
  const hoy = fechaLima(ahora);
  const inicio = instanteDesdeHoraLima(sumarDias(hoy, -7), 6);

  const idDueno = await crearUsuario(db, { nombre: "Dueña Inventada", correo: credenciales.duenoCorreo, contrasena: credenciales.duenoClave, rol: "dueno" }, inicio);
  const idVendedor = await crearUsuario(db, { nombre: "Vendedor Inventado", correo: credenciales.vendedorCorreo, contrasena: credenciales.vendedorClave, rol: "vendedor" }, inicio);
  const dueno: Usuario = { id: idDueno, nombre: "Dueña Inventada", correo: credenciales.duenoCorreo, rol: "dueno" };
  const vendedor: Usuario = { id: idVendedor, nombre: "Vendedor Inventado", correo: credenciales.vendedorCorreo, rol: "vendedor" };

  const productos: (Semilla & { id: number })[] = [];
  for (const p of PRODUCTOS) {
    const datos = {
      nombre: p.nombre,
      unidad: p.unidad,
      precio: p.precio,
      costo: p.costo,
      stockMinimo: p.minimo,
      stockInicial: p.inicial,
      codigoBarras: CODIGOS[p.nombre] ? codigoEan13(CODIGOS[p.nombre]) : "",
    };
    productos.push({ ...p, id: await crearProducto(db, dueno, datos, inicio) });
  }

  const clientes = [];
  for (const c of CLIENTES) clientes.push({ ...(await crearCliente(db, dueno, c, inicio)), ruc: c.documento.length === 11 });
  const conRuc = clientes.filter((c) => c.ruc);
  const conDni = clientes.filter((c) => !c.ruc);

  const metodos: MetodoPago[] = ["efectivo", "efectivo", "efectivo", "efectivo", "billetera", "billetera", "billetera", "billetera", "billetera", "tarjeta"];
  let ventas = 0;
  let rechazadas = 0;

  for (let dias = -6; dias <= 0; dias++) {
    const fecha = sumarDias(hoy, dias);

    if (dias === -3) {
      // Reposición a media semana (salvo algunos productos, para que haya stock bajo).
      for (const p of productos) {
        if (SIN_REPOSICION.has(p.nombre)) continue;
        const { s: stock } = (await db.una<{ s: number }>("SELECT stock_milesimas AS s FROM productos WHERE id = $1", [p.id]))!;
        const minimo = Number(p.minimo.replace(",", ".")) * 1000;
        if (stock < minimo * 2) {
          await ajustarStock(db, dueno, { productoId: p.id, cantidad: p.unidad === "kg" ? `${p.minimo},000` : String(Number(p.minimo) * 3), motivo: "Reposición" }, instanteDesdeHoraLima(fecha, 7, 15));
        }
      }
    }
    if (dias === -1) {
      const pollo = productos.find((p) => p.nombre === "Pollo Inventado")!;
      try {
        await ajustarStock(db, dueno, { productoId: pollo.id, cantidad: "-0,050", motivo: "Diferencia de balanza" }, instanteDesdeHoraLima(fecha, 21, 50));
      } catch (error) {
        // si ya no queda pollo, no hay nada que ajustar
        if (!(error instanceof ErrorNegocio)) throw error;
      }
    }

    // Horario de atención 07:00 a 22:00; hoy solo hasta la hora actual.
    const minutoInicio = 7 * 60;
    const minutoFinDia = 22 * 60;
    const minutosAhora = Math.floor((ahora.getTime() - instanteDesdeHoraLima(hoy, 0).getTime()) / 60000) - 1;
    const minutoFin = dias === 0 ? Math.min(minutoFinDia, minutosAhora) : minutoFinDia;
    const desde = dias === 0 && minutoFin < minutoInicio + 30 ? 0 : minutoInicio;
    if (minutoFin <= desde) continue;

    const cantidadVentas = Math.max(1, Math.round(azar.entero(14, 24) * ((minutoFin - desde) / (minutoFinDia - minutoInicio))));
    const minutos = Array.from({ length: cantidadVentas }, () => azar.entero(desde, minutoFin)).sort((a, b) => a - b);

    for (const [i, minuto] of minutos.entries()) {
      const lineas = Array.from({ length: azar.entero(1, 4) }, () => {
        const p = azar.elegir(productos);
        const cantidad = p.unidad === "kg" ? `${azar.entero(0, 1)},${String(azar.entero(5, 99) * 10).padStart(3, "0")}` : String(azar.entero(1, 3));
        return { productoId: p.id, cantidad };
      });
      // ~15 % Factura a un cliente con RUC, ~20 % Boleta a un cliente con DNI, el resto "Cliente varios".
      const tirada = azar.siguiente();
      const [clienteId, comprobante] =
        tirada < 0.15
          ? [azar.elegir(conRuc).id, "factura"]
          : tirada < 0.35
            ? [azar.elegir(conDni).id, "boleta"]
            : [ID_CLIENTE_VARIOS, "boleta"];
      try {
        await cobrar(
          db,
          azar.siguiente() < 0.8 ? vendedor : dueno,
          {
            claveCobro: `semilla-${fecha}-${String(i).padStart(4, "0")}`,
            metodoPago: azar.elegir(metodos),
            clienteId,
            comprobante,
            lineas,
          },
          instanteDesdeHoraLima(fecha, Math.floor(minuto / 60), minuto % 60),
        );
        ventas++;
      } catch (error) {
        if (!(error instanceof ErrorStockInsuficiente)) throw error;
        rechazadas++;
      }
    }
  }

  const descuadrados = await productosDescuadrados(db);
  const { n: negativos } = (await db.una<{ n: number }>("SELECT COUNT(*) AS n FROM productos WHERE stock_milesimas < 0"))!;
  const { n: facturasSinRuc } = (await db.una<{ n: number }>(
    "SELECT COUNT(*) AS n FROM ventas WHERE tipo_comprobante = 'factura' AND length(coalesce(cliente_documento, '')) <> 11",
  ))!;
  const comprobantes = await db.consultar<{ t: string; n: number }>(
    "SELECT tipo_comprobante AS t, COUNT(*) AS n FROM ventas GROUP BY tipo_comprobante ORDER BY t",
  );
  const resumen = await resumenDelDia(db, dueno, hoy);
  await pool.end();

  console.log("Base de datos: local");
  console.log(`Usuarios: 2 · Productos: ${productos.length} · Ventas: ${ventas} (rechazadas por stock: ${rechazadas})`);
  console.log(`Hoy (${hoy}): ${resumen.numeroVentas} ventas por ${formatearSoles(resumen.totalCentimos)} · stock bajo: ${resumen.stockBajo.length}`);
  console.log(`Consistencia: ${descuadrados.length === 0 ? "OK" : `${descuadrados.length} productos descuadrados`} · stock negativo: ${negativos}`);
  console.log(`Clientes: ${CLIENTES.length + 1} · Comprobantes: ${comprobantes.map((c) => `${c.t} ${c.n}`).join(", ")} · facturas sin RUC: ${facturasSinRuc}`);
  if (descuadrados.length > 0 || negativos > 0 || facturasSinRuc > 0) process.exit(1);
}

main().catch((error: unknown) => {
  // Solo el tipo y el código: el mensaje de un error de Postgres puede traer valores (design D7).
  const codigo = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "";
  console.error(`La siembra falló: ${error instanceof Error ? error.name : "error"}${codigo ? ` (código ${codigo})` : ""}`);
  process.exit(1);
});
