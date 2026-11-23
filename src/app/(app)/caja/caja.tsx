"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { formatearCantidad, type Unidad } from "@/servidor/dominio/cantidades";
import { formatearSoles } from "@/servidor/dominio/dinero";
import { METODOS_PAGO, NOMBRES_METODO_PAGO, type MetodoPago } from "@/servidor/dominio/pagos";
import type { Cotizacion } from "@/servidor/servicios/cobro";
import type { ProductoCaja } from "@/servidor/servicios/productos";
import { buscarProductosAccion, cobrarAccion, cotizarAccion } from "./acciones";

type Linea = { producto: ProductoCaja; cantidad: string };

/** La clave se genera al crear el carrito (no en cada clic) y se renueva solo tras una venta exitosa. */
const nuevaClave = () => crypto.randomUUID();

const sufijoPrecio = (unidad: Unidad) => (unidad === "kg" ? " / kg" : "");

function sumarUno(cantidad: string): string {
  const actual = Number.parseInt(cantidad, 10);
  return String(Number.isFinite(actual) && actual > 0 ? actual + 1 : 1);
}

export function Caja() {
  const [busqueda, setBusqueda] = useState("");
  const [resultados, setResultados] = useState<ProductoCaja[] | null>(null);
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [metodo, setMetodo] = useState<MetodoPago | "">("");
  const [clave, setClave] = useState(nuevaClave);
  const [cotizacion, setCotizacion] = useState<Cotizacion | null>(null);
  const [errorCotizacion, setErrorCotizacion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [cobrando, iniciarCobro] = useTransition();
  const enviando = useRef(false);
  const ultimaCotizacion = useRef(0);

  async function buscar(texto: string) {
    if (!texto.trim()) return setResultados(null);
    const respuesta = await buscarProductosAccion(texto);
    if (respuesta.ok) setResultados(respuesta.datos);
    else setError(respuesta.error);
  }

  useEffect(() => {
    const temporizador = setTimeout(() => void buscar(busqueda), 250);
    return () => clearTimeout(temporizador);
  }, [busqueda]);

  // El total siempre lo calcula el servidor.
  useEffect(() => {
    if (lineas.length === 0) {
      setCotizacion(null);
      setErrorCotizacion(null);
      return;
    }
    const numero = ++ultimaCotizacion.current;
    const temporizador = setTimeout(async () => {
      const respuesta = await cotizarAccion(lineas.map((l) => ({ productoId: l.producto.id, cantidad: l.cantidad })));
      if (numero !== ultimaCotizacion.current) return;
      if (respuesta.ok) {
        setCotizacion(respuesta.datos);
        setErrorCotizacion(null);
      } else {
        setCotizacion(null);
        setErrorCotizacion(respuesta.error);
      }
    }, 200);
    return () => clearTimeout(temporizador);
  }, [lineas]);

  function agregar(producto: ProductoCaja) {
    setExito(null);
    setLineas((actuales) => {
      const existente = actuales.find((l) => l.producto.id === producto.id);
      if (!existente) return [...actuales, { producto, cantidad: "1" }];
      if (producto.unidad === "kg") return actuales; // en kg se corrige el peso en su línea
      return actuales.map((l) => (l === existente ? { ...l, cantidad: sumarUno(l.cantidad) } : l));
    });
  }

  function cambiarCantidad(productoId: number, cantidad: string) {
    setLineas((actuales) => actuales.map((l) => (l.producto.id === productoId ? { ...l, cantidad } : l)));
  }

  function quitar(productoId: number) {
    setLineas((actuales) => actuales.filter((l) => l.producto.id !== productoId));
  }

  function cobrar() {
    if (enviando.current) return; // primer filtro contra el doble clic; el servidor garantiza el resto
    setError(null);
    setExito(null);
    if (!metodo) {
      setError("Elige un método de pago");
      return;
    }
    enviando.current = true;
    iniciarCobro(async () => {
      try {
        const respuesta = await cobrarAccion({
          claveCobro: clave,
          metodoPago: metodo,
          lineas: lineas.map((l) => ({ productoId: l.producto.id, cantidad: l.cantidad })),
        });
        if (respuesta.ok) {
          setExito(`Venta registrada: ${formatearSoles(respuesta.datos.totalCentimos)}`);
          setLineas([]);
          setMetodo("");
          setClave(nuevaClave());
          await buscar(busqueda);
        } else {
          // El carrito y la clave se conservan para reintentar (por ejemplo, tras un ajuste de stock).
          setError(respuesta.error);
        }
      } finally {
        enviando.current = false;
      }
    });
  }

  const subtotalDe = (productoId: number) =>
    cotizacion?.lineas.find((l) => l.productoId === productoId)?.subtotalCentimos;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
      <section aria-labelledby="titulo-buscar" className="space-y-3">
        <h1 id="titulo-buscar" className="text-xl font-semibold">
          Caja
        </h1>
        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar producto por nombre…"
          aria-label="Buscar producto"
          className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-lg"
          autoFocus
        />
        {resultados && resultados.length === 0 && (
          <p className="text-stone-600">No se encontraron productos</p>
        )}
        {resultados && resultados.length > 0 && (
          <ul aria-label="Resultados" className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {resultados.map((producto) => (
              <li key={producto.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-medium">{producto.nombre}</p>
                  <p className="text-sm text-stone-600">
                    {formatearSoles(producto.precioCentimos)}
                    {sufijoPrecio(producto.unidad)} · Stock: {formatearCantidad(producto.stockMilesimas, producto.unidad)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => agregar(producto)}
                  aria-label={`Agregar ${producto.nombre}`}
                  className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  Agregar
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="titulo-carrito" className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4">
        <h2 id="titulo-carrito" className="text-lg font-semibold">
          Carrito
        </h2>
        {lineas.length === 0 ? (
          <p className="text-stone-600">El carrito está vacío.</p>
        ) : (
          <ul aria-label="Carrito" className="space-y-3">
            {lineas.map(({ producto, cantidad }) => {
              const subtotal = subtotalDe(producto.id);
              return (
                <li key={producto.id} data-testid="linea-carrito" className="rounded-lg border border-stone-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium">{producto.nombre}</p>
                    <button
                      type="button"
                      onClick={() => quitar(producto.id)}
                      aria-label={`Quitar ${producto.nombre}`}
                      className="text-sm text-red-700 hover:underline"
                    >
                      Quitar
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-sm">
                      <span>Cantidad</span>
                      <input
                        value={cantidad}
                        onChange={(e) => cambiarCantidad(producto.id, e.target.value)}
                        inputMode={producto.unidad === "kg" ? "decimal" : "numeric"}
                        aria-label={`Cantidad de ${producto.nombre}`}
                        className="w-24 rounded-lg border border-stone-300 px-2 py-1 text-right"
                      />
                      <span>{producto.unidad === "kg" ? "kg" : "u."}</span>
                    </label>
                    <span className="font-medium tabular-nums" data-testid="subtotal">
                      {subtotal === undefined ? "—" : formatearSoles(subtotal)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {errorCotizacion && <p className="text-sm text-red-700">{errorCotizacion}</p>}

        <div className="flex items-center justify-between border-t border-stone-200 pt-3 text-xl font-bold">
          <span>Total</span>
          <span data-testid="total" className="tabular-nums">
            {cotizacion ? formatearSoles(cotizacion.totalCentimos) : formatearSoles(0)}
          </span>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">Método de pago</legend>
          <div className="grid grid-cols-2 gap-2">
            {METODOS_PAGO.map((m) => (
              <label
                key={m}
                className={`cursor-pointer rounded-lg border px-3 py-2 text-center text-sm ${
                  metodo === m ? "border-emerald-700 bg-emerald-50 font-semibold" : "border-stone-300"
                }`}
              >
                <input
                  type="radio"
                  name="metodo"
                  value={m}
                  checked={metodo === m}
                  onChange={() => setMetodo(m)}
                  className="sr-only"
                />
                {NOMBRES_METODO_PAGO[m]}
              </label>
            ))}
          </div>
        </fieldset>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        {exito && (
          <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {exito}
          </p>
        )}

        <button
          type="button"
          onClick={cobrar}
          disabled={cobrando || lineas.length === 0}
          className="w-full rounded-xl bg-emerald-700 px-4 py-3 text-lg font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
        >
          {cobrando ? "Cobrando…" : "Cobrar"}
        </button>
      </section>
    </div>
  );
}
