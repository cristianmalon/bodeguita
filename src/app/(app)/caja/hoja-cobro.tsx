"use client";

import { useEffect, useRef, useState } from "react";
import { UserPlus } from "lucide-react";
import { claseEtiqueta } from "@/components/campos";
import { MensajeError } from "@/components/mensajes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { MENSAJE_FACTURA_SIN_RUC, NOMBRES_COMPROBANTE, TIPOS_COMPROBANTE, type TipoComprobante } from "@/servidor/dominio/comprobantes";
import { formatearSoles } from "@/servidor/dominio/dinero";
import { METODOS_PAGO, NOMBRES_METODO_PAGO, type MetodoPago } from "@/servidor/dominio/pagos";
import type { ClienteCaja } from "@/servidor/servicios/clientes";
import { buscarClientesAccion, crearClienteAccion } from "./acciones";
import { OpcionesRadio } from "./opciones-radio";

export const CLIENTE_VARIOS: ClienteCaja = {
  id: 1,
  nombre: "Cliente varios",
  documentoVisible: null,
  tieneRuc: false,
  esGenerico: true,
};

function useEsEscritorio() {
  const [es, setEs] = useState(false);
  useEffect(() => {
    const consulta = window.matchMedia("(min-width: 1024px)");
    const actualizar = () => setEs(consulta.matches);
    actualizar();
    consulta.addEventListener("change", actualizar);
    return () => consulta.removeEventListener("change", actualizar);
  }, []);
  return es;
}

type Props = {
  abierta: boolean;
  onAbiertaCambia: (abierta: boolean) => void;
  totalCentimos: number;
  cliente: ClienteCaja;
  onCliente: (cliente: ClienteCaja) => void;
  comprobante: TipoComprobante;
  onComprobante: (tipo: TipoComprobante) => void;
  metodo: MetodoPago;
  onMetodo: (metodo: MetodoPago) => void;
  error: string | null;
  cobrando: boolean;
  onConfirmar: () => void;
};

/** Hoja de cobro: cliente, comprobante y método. Solo "Confirmar cobro" registra la venta. */
export function HojaCobro(props: Props) {
  const esEscritorio = useEsEscritorio();
  const [texto, setTexto] = useState("");
  const [resultados, setResultados] = useState<ClienteCaja[]>([]);
  const [errorClientes, setErrorClientes] = useState<string | null>(null);
  const [agregando, setAgregando] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [nuevoDocumento, setNuevoDocumento] = useState("");
  const [claveAlta, setClaveAlta] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [errorAlta, setErrorAlta] = useState<string | null>(null);
  const guardandoRef = useRef(false);
  const textoActual = useRef("");
  textoActual.current = texto;

  // Búsqueda de clientes (el servidor enmascara el documento para el vendedor).
  useEffect(() => {
    if (!props.abierta) return;
    const temporizador = setTimeout(async () => {
      const respuesta = await buscarClientesAccion(texto);
      if (texto !== textoActual.current) return; // respuesta de una búsqueda anterior
      if (respuesta.ok) {
        setResultados(respuesta.datos);
        setErrorClientes(null);
      } else setErrorClientes(respuesta.error);
    }, 200);
    return () => clearTimeout(temporizador);
  }, [texto, props.abierta]);

  function abrirAlta() {
    setAgregando(true);
    setNuevoNombre(texto);
    setNuevoDocumento("");
    setErrorAlta(null);
    setClaveAlta(crypto.randomUUID()); // un mismo envío del formulario crea como máximo un cliente
  }

  async function guardarCliente() {
    if (guardandoRef.current) return;
    guardandoRef.current = true;
    setGuardando(true);
    setErrorAlta(null);
    try {
      const respuesta = await crearClienteAccion({ nombre: nuevoNombre, documento: nuevoDocumento, claveAlta });
      if (respuesta.ok) {
        props.onCliente(respuesta.datos);
        setResultados([respuesta.datos]);
        setTexto("");
        setAgregando(false);
      } else setErrorAlta(respuesta.error);
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  }

  const avisoFactura = props.comprobante === "factura" && !props.cliente.tieneRuc ? MENSAJE_FACTURA_SIN_RUC : null;
  // El cliente elegido siempre aparece como opción, aunque no esté en los resultados de la búsqueda.
  const opcionesCliente = [props.cliente, ...resultados.filter((c) => c.id !== props.cliente.id)];

  // Un doble clic en "Cobrar" no debe cerrar la hoja: el segundo clic cae sobre el fondo recién abierto.
  const abiertaDesde = useRef(0);
  useEffect(() => {
    if (props.abierta) abiertaDesde.current = Date.now();
  }, [props.abierta]);

  return (
    <Sheet
      open={props.abierta}
      onOpenChange={(abierta, detalles) => {
        if (!abierta && detalles?.reason === "outside-press" && Date.now() - abiertaDesde.current < 600) return;
        props.onAbiertaCambia(abierta);
      }}
    >
      <SheetContent
        side={esEscritorio ? "right" : "bottom"}
        className="max-h-[92dvh] gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      >
        <SheetHeader className="pr-14">
          <SheetTitle className="text-lg font-semibold">Cobro</SheetTitle>
          <SheetDescription>Elige el cliente, el comprobante y el método de pago.</SheetDescription>
        </SheetHeader>

        <div className="space-y-5 px-4 pb-4">
          <section aria-labelledby="titulo-cliente" className="space-y-2">
            <h3 id="titulo-cliente" className="text-sm font-medium">
              Cliente: <span className="font-semibold">{props.cliente.nombre}</span>
              {props.cliente.documentoVisible && <span className="text-muted-foreground"> · {props.cliente.documentoVisible}</span>}
            </h3>
            <Input
              type="search"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Nombre o documento completo"
              aria-label="Buscar cliente"
            />
            {errorClientes && <MensajeError>{errorClientes}</MensajeError>}
            <OpcionesRadio
              leyenda="Cliente"
              nombre="cliente"
              columnas={1}
              valor={String(props.cliente.id)}
              onCambio={(id) => {
                const elegido = opcionesCliente.find((c) => String(c.id) === id);
                if (elegido) props.onCliente(elegido);
              }}
              opciones={opcionesCliente.map((c) => ({ valor: String(c.id), etiqueta: c.nombre, detalle: c.documentoVisible }))}
            />
            {texto.trim() !== "" && resultados.length === 0 && <p className="text-sm text-muted-foreground">No se encontraron clientes</p>}

            {!agregando ? (
              <Button type="button" variant="outline" onClick={abrirAlta} className="w-full">
                <UserPlus aria-hidden />
                Agregar cliente
              </Button>
            ) : (
              <div className="space-y-3 rounded-lg border p-3">
                <label className="block space-y-1.5">
                  <span className={claseEtiqueta}>Nombre del cliente</span>
                  <Input value={nuevoNombre} onChange={(e) => setNuevoNombre(e.target.value)} maxLength={100} />
                </label>
                <label className="block space-y-1.5">
                  <span className={claseEtiqueta}>Documento (DNI o RUC, opcional)</span>
                  <Input value={nuevoDocumento} onChange={(e) => setNuevoDocumento(e.target.value)} inputMode="numeric" maxLength={20} />
                </label>
                {errorAlta && <MensajeError>{errorAlta}</MensajeError>}
                <div className="flex gap-2">
                  <Button type="button" onClick={guardarCliente} disabled={guardando} className="flex-1">
                    Guardar
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setAgregando(false)} className="flex-1">
                    Cancelar
                  </Button>
                </div>
              </div>
            )}
          </section>

          <OpcionesRadio
            leyenda="Comprobante"
            nombre="comprobante"
            columnas={2}
            valor={props.comprobante}
            onCambio={props.onComprobante}
            opciones={TIPOS_COMPROBANTE.map((t) => ({ valor: t, etiqueta: NOMBRES_COMPROBANTE[t] }))}
          />
          {avisoFactura && <MensajeError>{avisoFactura}</MensajeError>}

          <OpcionesRadio
            leyenda="Método de pago"
            nombre="metodo"
            columnas={3}
            valor={props.metodo}
            onCambio={props.onMetodo}
            opciones={METODOS_PAGO.map((m) => ({ valor: m, etiqueta: NOMBRES_METODO_PAGO[m] }))}
          />

          {/* Si el servidor rechaza con el mismo aviso de factura, no se repite. */}
          {props.error && props.error !== avisoFactura && <MensajeError>{props.error}</MensajeError>}
        </div>

        <SheetFooter className="sticky bottom-0 border-t bg-popover">
          <div className="flex items-center justify-between text-lg font-bold">
            <span>Total</span>
            <span data-testid="total-cobro" className="tabular-nums">
              {formatearSoles(props.totalCentimos)}
            </span>
          </div>
          <Button type="button" size="lg" onClick={props.onConfirmar} disabled={props.cobrando} className="h-14 w-full text-lg font-bold">
            {props.cobrando ? "Cobrando…" : "Confirmar cobro"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
