import "server-only";
import { asegurarRol, type Usuario } from "../auth/usuarios";
import type { Db } from "../db/tipos";
import { fechaLima } from "../dominio/fechas";
import { leerConfigAsistente, limiteDiarioVigente, type ConfigAsistente } from "./config";
import { validarEntrada, type TipoEntrada } from "./entrada";
import { ErrorAsistente, MENSAJES_ASISTENTE } from "./errores";
import type { Grafico } from "./graficos";
import { preguntasRestantes, reservarCupo } from "./limite";
import type { ModeloAsistente } from "./modelo";
import { responderReal } from "./real";
import { registrarUsoAsistente } from "./registro";
import { responderSimulado } from "./simulado";

type Entorno = Record<string, string | undefined>;

export type DependenciasAsistente = {
  /** Conexión de solo lectura para las consultas (design D3). */
  lectura: Db;
  /** Crea el cliente del modelo real; solo se usa en modo real. */
  crearModelo?: (config: Extract<ConfigAsistente, { modo: "real" }>) => ModeloAsistente | Promise<ModeloAsistente>;
  env?: Entorno;
  ahora?: Date;
};

export type RespuestaAsistente = { respuesta: string; graficos: Grafico[]; restantes: number };

/** Patrones de secretos que nunca pueden salir en una respuesta (design D8). */
const PATRON_CLAVE_ANTHROPIC = /sk-ant-[A-Za-z0-9_-]{8,}/;

export function contieneSecreto(texto: string, env: Entorno): boolean {
  if (PATRON_CLAVE_ANTHROPIC.test(texto)) return true;
  return [env.ANTHROPIC_API_KEY, env.AUTH_SECRET, env.E2E_DUENO_PASSWORD, env.E2E_VENDEDOR_PASSWORD].some((valor) => {
    const v = (valor ?? "").trim();
    return v.length >= 8 && texto.includes(v);
  });
}

/**
 * Caso de uso del asistente. Verifica el rol ANTES de todo; las entradas inválidas, la falta de
 * configuración y el límite se rechazan antes de consultar o llamar al modelo.
 */
export async function consultarAsistente(db: Db, usuario: Usuario, entradaBruta: unknown, deps: DependenciasAsistente): Promise<RespuestaAsistente> {
  asegurarRol(usuario, "dueno");
  const env = deps.env ?? process.env;
  let tipo: TipoEntrada | "desconocido" = "desconocido";
  let modo: "simulado" | "real" | "ninguno" = "ninguno";

  try {
    const entrada = validarEntrada(entradaBruta);
    tipo = entrada.tipo;

    const lectura = leerConfigAsistente(env);
    if (!lectura.ok) throw new ErrorAsistente(MENSAJES_ASISTENTE.noConfigurado, "no_configurado");
    const config = lectura.config;
    modo = config.modo;

    const hoy = fechaLima(deps.ahora ?? new Date());
    const restantes = await reservarCupo(db, usuario.id, hoy, config.limiteDiario);
    if (restantes === null) throw new ErrorAsistente(MENSAJES_ASISTENTE.limite(config.limiteDiario), "limite");

    let texto: string;
    let graficos: Grafico[];
    let tokens: { tokensEntrada?: number; tokensSalida?: number } = {};
    if (config.modo === "simulado") {
      ({ texto, graficos } = await responderSimulado(deps.lectura, entrada, hoy));
    } else {
      if (!deps.crearModelo) throw new ErrorAsistente(MENSAJES_ASISTENTE.noConfigurado, "no_configurado");
      const real = await responderReal(deps.lectura, entrada, hoy, config, await deps.crearModelo(config));
      texto = real.texto;
      graficos = real.graficos;
      tokens = { tokensEntrada: real.tokensEntrada, tokensSalida: real.tokensSalida };
    }

    // Los rótulos de los gráficos (nombres de productos) también se revisan.
    if (contieneSecreto(texto, env) || contieneSecreto(JSON.stringify(graficos), env)) throw new ErrorAsistente(MENSAJES_ASISTENTE.rechazo, "rechazo");
    registrarUsoAsistente({ tipo, modo, resultado: "ok", ...tokens });
    return { respuesta: texto, graficos, restantes };
  } catch (error) {
    registrarUsoAsistente({ tipo, modo, resultado: error instanceof ErrorAsistente ? error.resultado : "error" });
    throw error;
  }
}

/** Preguntas que le quedan hoy al dueño (para mostrar al abrir el resumen). */
export async function preguntasRestantesHoy(
  db: Db,
  usuario: Usuario,
  env: Entorno = process.env,
  ahora: Date = new Date(),
): Promise<number> {
  asegurarRol(usuario, "dueno");
  const lectura = leerConfigAsistente(env);
  const limite = lectura.ok ? lectura.config.limiteDiario : limiteDiarioVigente(env);
  return preguntasRestantes(db, usuario.id, fechaLima(ahora), limite);
}
