"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Search, ShoppingCart, Trash2, Zap } from "lucide-react";
import { MensajeError, MensajeExito } from "@/components/mensajes";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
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

export function Caja({ frecuentes }: { frecuentes: ProductoCaja[] }) {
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
  const router = useRouter();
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
          router.refresh(); // recalcula en el servidor los frecuentes y su stock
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
    <div className="grid items-start gap-6 pb-20 lg:grid-cols-[1fr_420px] lg:pb-0">
      {/* Solo en celular: total siempre visible y acceso directo al carrito. */}
      {lineas.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-card/95 px-4 py-2 backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <span className="text-sm text-muted-foreground">
              {lineas.length} {lineas.length === 1 ? "producto" : "productos"} ·{" "}
              <strong className="text-base text-foreground tabular-nums">
                {formatearSoles(cotizacion?.totalCentimos ?? 0)}
              </strong>
            </span>
            <a href="#carrito" className={buttonVariants()}>
              <ShoppingCart aria-hidden />
              Ir al carrito
            </a>
          </div>
        </div>
      )}
      <section aria-labelledby="titulo-buscar" className="space-y-4">
        <h1 id="titulo-buscar" className="text-2xl font-semibold">
          Caja
        </h1>

        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar producto por nombre…"
            aria-label="Buscar producto"
            className="h-12 pl-10 text-lg md:text-lg"
            autoFocus
          />
        </div>

        {frecuentes.length > 0 && (
          <section aria-labelledby="titulo-frecuentes" className="space-y-2">
            <h2 id="titulo-frecuentes" className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
              <Zap aria-hidden className="size-4" />
              Frecuentes
            </h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {frecuentes.map((producto) => (
                <Button
                  key={producto.id}
                  type="button"
                  variant="outline"
                  onClick={() => agregar(producto)}
                  className="h-auto min-h-14 flex-col items-start justify-center gap-0.5 py-2 text-left whitespace-normal"
                >
                  {/* El nombre accesible incluye todo el texto visible: "Frecuente: <nombre> <precio> · Stock: N". */}
                  <span className="line-clamp-2 font-medium">
                    <span className="sr-only">Frecuente: </span>
                    {producto.nombre}
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {formatearSoles(producto.precioCentimos)}
                    {sufijoPrecio(producto.unidad)} · Stock: {formatearCantidad(producto.stockMilesimas, producto.unidad)}
                  </span>
                </Button>
              ))}
            </div>
          </section>
        )}

        {resultados && resultados.length === 0 && <p className="text-muted-foreground">No se encontraron productos</p>}
        {resultados && resultados.length > 0 && (
          <Card className="py-0">
            <ul aria-label="Resultados" className="divide-y">
              {resultados.map((producto) => (
                <li key={producto.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{producto.nombre}</p>
                    <p className="text-sm text-muted-foreground">
                      {formatearSoles(producto.precioCentimos)}
                      {sufijoPrecio(producto.unidad)} · Stock: {formatearCantidad(producto.stockMilesimas, producto.unidad)}
                    </p>
                  </div>
                  <Button type="button" onClick={() => agregar(producto)} aria-label={`Agregar ${producto.nombre}`}>
                    <Plus aria-hidden />
                    Agregar
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      <section id="carrito" aria-labelledby="titulo-carrito" className="scroll-mt-4 lg:sticky lg:top-4">
      <Card>
        <CardHeader>
          <CardTitle id="titulo-carrito" className="flex items-center gap-2 text-lg font-semibold">
            <ShoppingCart aria-hidden className="size-5" />
            <h2>Carrito</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {lineas.length === 0 ? (
            <p className="text-muted-foreground">El carrito está vacío.</p>
          ) : (
            <ul aria-label="Carrito" className="space-y-3">
              {lineas.map(({ producto, cantidad }) => {
                const subtotal = subtotalDe(producto.id);
                return (
                  <li key={producto.id} data-testid="linea-carrito" className="rounded-lg border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="pt-2 font-medium">{producto.nombre}</p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => quitar(producto.id)}
                        aria-label={`Quitar ${producto.nombre}`}
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-sm">
                        <span>Cantidad</span>
                        <Input
                          value={cantidad}
                          onChange={(e) => cambiarCantidad(producto.id, e.target.value)}
                          inputMode={producto.unidad === "kg" ? "decimal" : "numeric"}
                          aria-label={`Cantidad de ${producto.nombre}`}
                          className="w-24 text-right"
                        />
                        <span className="text-muted-foreground">{producto.unidad === "kg" ? "kg" : "u."}</span>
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

          {errorCotizacion && <MensajeError>{errorCotizacion}</MensajeError>}

          <div className="flex items-center justify-between border-t pt-3 text-xl font-bold">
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
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-input bg-card px-3 text-sm font-medium transition-colors hover:bg-muted",
                    "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                    "has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-checked:hover:bg-primary",
                  )}
                >
                  <input
                    type="radio"
                    name="metodo"
                    value={m}
                    checked={metodo === m}
                    onChange={() => setMetodo(m)}
                    className="sr-only"
                  />
                  {metodo === m && <Check aria-hidden className="size-4" />}
                  {NOMBRES_METODO_PAGO[m]}
                </label>
              ))}
            </div>
          </fieldset>

          {error && <MensajeError>{error}</MensajeError>}
          {exito && <MensajeExito>{exito}</MensajeExito>}

          <Button type="button" size="lg" onClick={cobrar} disabled={cobrando || lineas.length === 0} className="h-14 w-full text-lg font-bold">
            {cobrando ? "Cobrando…" : "Cobrar"}
          </Button>
        </CardContent>
      </Card>
      </section>
    </div>
  );
}
