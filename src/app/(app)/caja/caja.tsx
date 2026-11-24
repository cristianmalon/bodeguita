"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PackagePlus, Plus, Scale, Search, ShoppingCart, Trash2, Zap } from "lucide-react";
import { MensajeError, MensajeExito } from "@/components/mensajes";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ESCALA, formatearCantidad, limitarAlStock, milesimasATexto, parsearCantidad, type Unidad } from "@/servidor/dominio/cantidades";
import { formatearSoles } from "@/servidor/dominio/dinero";
import type { TipoComprobante } from "@/servidor/dominio/comprobantes";
import type { MetodoPago } from "@/servidor/dominio/pagos";
import type { ClienteCaja } from "@/servidor/servicios/clientes";
import type { Cotizacion } from "@/servidor/servicios/cobro";
import type { ProductoCaja } from "@/servidor/servicios/productos";
import { buscarPorCodigoAccion, buscarProductosAccion, cobrarAccion, cotizarAccion } from "./acciones";
import { CLIENTE_VARIOS, HojaCobro } from "./hoja-cobro";

/** `aviso` = "Solo quedan N" cuando la cantidad se recortó al stock conocido por la caja. */
type Linea = { producto: ProductoCaja; cantidad: string; aviso?: string; avisoVersion?: number };

const avisoStock = (producto: ProductoCaja) => `Solo quedan ${formatearCantidad(producto.stockMilesimas, producto.unidad)}`;

/** Texto de cantidad de una línea, recortado al stock disponible (D12). El servidor valida de nuevo al cobrar. */
function lineaConTope(producto: ProductoCaja, milesimas: number, anterior?: Linea): Linea {
  const { milesimas: permitida, recortada } = limitarAlStock(milesimas, producto.stockMilesimas);
  return {
    producto,
    cantidad: milesimasATexto(permitida, producto.unidad),
    aviso: recortada ? avisoStock(producto) : undefined,
    // Cada recorte cambia la versión: el aviso se vuelve a anunciar aunque el texto sea el mismo.
    avisoVersion: (anterior?.avisoVersion ?? 0) + (recortada ? 1 : 0),
  };
}

function leerMilesimas(texto: string, unidad: Unidad): number | null {
  try {
    return parsearCantidad(texto, unidad);
  } catch {
    return null;
  }
}

/** La clave se genera al crear el carrito (no en cada clic) y se renueva solo tras una venta exitosa. */
const nuevaClave = () => crypto.randomUUID();

const sufijoPrecio = (unidad: Unidad) => (unidad === "kg" ? " / kg" : "");

/** Un lector de código de barras escribe solo dígitos (8 a 14) y pulsa Enter. */
const esCodigo = (texto: string) => /^\d{8,14}$/.test(texto);

type AvisoEscaneo = { mensaje: string; codigoParaRegistrar?: string };


export function Caja({ frecuentes }: { frecuentes: ProductoCaja[] }) {
  const [busqueda, setBusqueda] = useState("");
  const [resultados, setResultados] = useState<ProductoCaja[] | null>(null);
  const [lineas, setLineas] = useState<Linea[]>([]);
  // Lo elegido en la hoja de cobro vive aquí: cerrar y abrir la hoja lo conserva.
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [metodo, setMetodo] = useState<MetodoPago>("efectivo");
  const [comprobante, setComprobante] = useState<TipoComprobante>("boleta");
  const [cliente, setCliente] = useState<ClienteCaja>(CLIENTE_VARIOS);
  const [clave, setClave] = useState(nuevaClave);
  const [cotizacion, setCotizacion] = useState<Cotizacion | null>(null);
  const [errorCotizacion, setErrorCotizacion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null); // solo errores del cobro (se muestran en la hoja)
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [cobrando, iniciarCobro] = useTransition();
  const router = useRouter();
  const enviando = useRef(false);
  const ultimaCotizacion = useRef(0);
  // Escaneo: el buscador conserva el foco para escanear un producto tras otro.
  const buscador = useRef<HTMLInputElement>(null);
  const busquedaActual = useRef("");
  const [panelKilos, setPanelKilos] = useState<{ producto: ProductoCaja; texto: string; error: string | null } | null>(null);
  const [avisoEscaneo, setAvisoEscaneo] = useState<AvisoEscaneo | null>(null);

  const enfocarBuscador = () => setTimeout(() => buscador.current?.focus(), 0);

  async function buscar(texto: string) {
    if (!texto.trim()) return setResultados(null);
    const respuesta = await buscarProductosAccion(texto);
    if (texto !== busquedaActual.current) return; // respuesta vieja (por ejemplo, tras un escaneo)
    if (respuesta.ok) {
      setResultados(respuesta.datos);
      setErrorBusqueda(null);
    } else setErrorBusqueda(respuesta.error);
  }

  function cambiarBusqueda(texto: string) {
    busquedaActual.current = texto;
    setBusqueda(texto);
    setAvisoEscaneo(null);
    setErrorBusqueda(null);
  }

  async function procesarCodigo(codigo: string) {
    cambiarBusqueda("");
    setResultados(null);
    setPanelKilos(null);
    setExito(null);
    const respuesta = await buscarPorCodigoAccion(codigo);
    if (!respuesta.ok) {
      setAvisoEscaneo({ mensaje: respuesta.error });
    } else if (respuesta.datos.estado === "encontrado") {
      const { producto } = respuesta.datos;
      if (producto.stockMilesimas === 0) {
        setAvisoEscaneo({ mensaje: `${producto.nombre} está agotado` });
        enfocarBuscador();
        return;
      }
      if (producto.unidad === "kg") {
        setPanelKilos({ producto, texto: "", error: null });
        return; // el foco va al campo de kilos
      }
      agregar(producto);
    } else if (respuesta.datos.estado === "inactivo") {
      setAvisoEscaneo({ mensaje: `El producto con código ${codigo} no está disponible` });
    } else {
      setAvisoEscaneo({
        mensaje: `El código ${codigo} no está registrado. Avisa al dueño para que lo registre`,
        codigoParaRegistrar: respuesta.datos.puedeRegistrar ? codigo : undefined,
      });
    }
    enfocarBuscador();
  }

  function confirmarKilos() {
    if (!panelKilos) return;
    // Un Enter con un código válido en el panel es un escaneo nuevo: cancela el panel y procesa el código.
    if (esCodigo(panelKilos.texto)) {
      void procesarCodigo(panelKilos.texto);
      return;
    }
    let kilos: number;
    try {
      kilos = parsearCantidad(panelKilos.texto, "kg");
    } catch (e) {
      setPanelKilos({ ...panelKilos, error: e instanceof Error ? e.message : "Cantidad no válida" });
      return;
    }
    const { producto } = panelKilos;
    setLineas((actuales) => {
      const existente = actuales.find((l) => l.producto.id === producto.id);
      if (!existente) return [...actuales, lineaConTope(producto, kilos)];
      // si la línea tenía un texto inválido, se reemplaza por los kilos nuevos
      const previos = leerMilesimas(existente.cantidad, "kg") ?? 0;
      return actuales.map((l) => (l === existente ? lineaConTope(producto, previos + kilos, l) : l));
    });
    setPanelKilos(null);
    enfocarBuscador();
  }

  function cancelarKilos() {
    setPanelKilos(null);
    enfocarBuscador();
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
      if (!existente) {
        if (producto.stockMilesimas === 0) return actuales; // agotado: no se agrega
        // Línea nueva con cantidad 1; solo se recorta (con aviso) si el stock no alcanza.
        if (producto.stockMilesimas >= ESCALA) return [...actuales, { producto, cantidad: "1" }];
        return [...actuales, lineaConTope(producto, ESCALA)];
      }
      // En kg se corrige el peso en su línea; solo se actualiza el stock conocido del producto.
      if (producto.unidad === "kg") return actuales.map((l) => (l === existente ? { ...l, producto } : l));
      const actual = leerMilesimas(existente.cantidad, "unidad") ?? 0;
      return actuales.map((l) => (l === existente ? lineaConTope(producto, actual + ESCALA, l) : l));
    });
    enfocarBuscador();
  }

  function cambiarCantidad(productoId: number, cantidad: string) {
    setLineas((actuales) =>
      actuales.map((l) => {
        if (l.producto.id !== productoId) return l;
        const milesimas = leerMilesimas(cantidad, l.producto.unidad);
        // Un texto inválido se deja tal cual: la cotización muestra su error.
        if (milesimas === null || milesimas <= l.producto.stockMilesimas) return { ...l, cantidad, aviso: undefined };
        return lineaConTope(l.producto, milesimas, l);
      }),
    );
  }

  function quitar(productoId: number) {
    setLineas((actuales) => actuales.filter((l) => l.producto.id !== productoId));
  }

  function abrirHoja() {
    setError(null);
    setExito(null);
    setHojaAbierta(true);
  }

  function confirmarCobro() {
    if (enviando.current) return; // primer filtro contra el doble clic; el servidor garantiza el resto
    setError(null);
    setExito(null);
    enviando.current = true;
    iniciarCobro(async () => {
      try {
        const respuesta = await cobrarAccion({
          claveCobro: clave,
          metodoPago: metodo,
          clienteId: cliente.id,
          comprobante,
          lineas: lineas.map((l) => ({ productoId: l.producto.id, cantidad: l.cantidad })),
        });
        if (respuesta.ok) {
          setExito(`Venta registrada: ${formatearSoles(respuesta.datos.totalCentimos)}`);
          setLineas([]);
          setHojaAbierta(false);
          setCliente(CLIENTE_VARIOS);
          setComprobante("boleta");
          setMetodo("efectivo");
          setClave(nuevaClave());
          await buscar(busqueda);
          router.refresh(); // recalcula en el servidor los frecuentes y su stock
          enfocarBuscador();
        } else {
          // El carrito, la clave y lo elegido se conservan para reintentar (por ejemplo, tras un ajuste de stock).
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
    <div className="grid items-start gap-6 pb-28 lg:grid-cols-[1fr_420px]">
      {/* Barra inferior, siempre visible: solo el total y "Cobrar". */}
      <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-card/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div>
            <p className="text-sm text-muted-foreground">Total</p>
            <p data-testid="total" className="text-2xl font-bold tabular-nums">
              {formatearSoles(cotizacion?.totalCentimos ?? 0)}
            </p>
          </div>
          <Button type="button" size="lg" onClick={abrirHoja} disabled={lineas.length === 0} className="h-14 min-w-40 text-lg font-bold">
            Cobrar
          </Button>
        </div>
      </div>
      <HojaCobro
        abierta={hojaAbierta}
        onAbiertaCambia={setHojaAbierta}
        totalCentimos={cotizacion?.totalCentimos ?? 0}
        cliente={cliente}
        onCliente={setCliente}
        comprobante={comprobante}
        onComprobante={setComprobante}
        metodo={metodo}
        onMetodo={setMetodo}
        error={error}
        cobrando={cobrando}
        onConfirmar={confirmarCobro}
      />
      <section aria-labelledby="titulo-buscar" className="space-y-4">
        <h1 id="titulo-buscar" className="text-2xl font-semibold">
          Caja
        </h1>

        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={buscador}
            type="search"
            value={busqueda}
            onChange={(e) => cambiarBusqueda(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (esCodigo(busqueda)) void procesarCodigo(busqueda); // otro texto: Enter no hace nada
            }}
            placeholder="Buscar por nombre o escanear código…"
            aria-label="Buscar producto"
            className="h-12 pl-10 text-lg md:text-lg"
            autoFocus
          />
        </div>

        {errorBusqueda && <MensajeError>{errorBusqueda}</MensajeError>}

        {avisoEscaneo && (
          <div className="space-y-2">
            <MensajeError>{avisoEscaneo.mensaje}</MensajeError>
            {avisoEscaneo.codigoParaRegistrar && (
              <Link
                href={`/productos/nuevo?codigo=${avisoEscaneo.codigoParaRegistrar}`}
                className={buttonVariants({ variant: "outline" })}
              >
                <PackagePlus aria-hidden />
                Registrar producto con este código
              </Link>
            )}
          </div>
        )}

        {panelKilos && (
          <Card className="ring-primary/40">
            <CardContent className="space-y-3">
              <label className="block space-y-1.5">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <Scale aria-hidden className="size-4" />
                  Kilos de {panelKilos.producto.nombre}
                </span>
                <Input
                  autoFocus
                  value={panelKilos.texto}
                  onChange={(e) => setPanelKilos({ ...panelKilos, texto: e.target.value, error: null })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      confirmarKilos();
                    } else if (e.key === "Escape") cancelarKilos();
                  }}
                  inputMode="decimal"
                  placeholder="0,750"
                  aria-invalid={panelKilos.error ? true : undefined}
                  aria-describedby={panelKilos.error ? "error-kilos" : undefined}
                />
              </label>
              {panelKilos.error && <MensajeError id="error-kilos">{panelKilos.error}</MensajeError>}
              <div className="flex gap-2">
                <Button type="button" onClick={confirmarKilos} className="flex-1">
                  Agregar
                </Button>
                <Button type="button" variant="ghost" onClick={cancelarKilos} className="flex-1">
                  Cancelar
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {frecuentes.length > 0 && busqueda.trim() === "" && (
          <section aria-labelledby="titulo-frecuentes" className="space-y-2">
            <h2 id="titulo-frecuentes" className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
              <Zap aria-hidden className="size-4" />
              Frecuentes
            </h2>
            <div className="grid grid-cols-3 gap-2">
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
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {producto.nombre}
                      {producto.stockMilesimas === 0 && (
                        <Badge id={`agotado-${producto.id}`} variant="destructive">
                          Agotado
                        </Badge>
                      )}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {formatearSoles(producto.precioCentimos)}
                      {sufijoPrecio(producto.unidad)} · Stock: {formatearCantidad(producto.stockMilesimas, producto.unidad)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={() => agregar(producto)}
                    aria-label={`Agregar ${producto.nombre}`}
                    disabled={producto.stockMilesimas === 0}
                    aria-describedby={producto.stockMilesimas === 0 ? `agotado-${producto.id}` : undefined}
                  >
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
              {lineas.map(({ producto, cantidad, aviso, avisoVersion }) => {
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
                          aria-describedby={aviso ? `aviso-linea-${producto.id}` : undefined}
                          className="w-24 text-right"
                        />
                        <span className="text-muted-foreground">{producto.unidad === "kg" ? "kg" : "u."}</span>
                      </label>
                      <span className="font-medium tabular-nums" data-testid="subtotal">
                        {subtotal === undefined ? "—" : formatearSoles(subtotal)}
                      </span>
                    </div>
                    {/* Región viva siempre montada: los lectores de pantalla anuncian cuando cambia su contenido. */}
                    <p
                      id={`aviso-linea-${producto.id}`}
                      aria-live="polite"
                      data-testid={aviso ? "aviso-stock" : undefined}
                      className={aviso ? "mt-2 rounded-md bg-warning-muted px-2 py-1 text-sm font-medium text-warning-foreground" : "sr-only"}
                    >
                      {aviso && <span key={avisoVersion}>{aviso}</span>}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}

          {errorCotizacion && <MensajeError>{errorCotizacion}</MensajeError>}

          {exito && <MensajeExito>{exito}</MensajeExito>}
        </CardContent>
      </Card>
      </section>
    </div>
  );
}
