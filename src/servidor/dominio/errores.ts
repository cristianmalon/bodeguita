/**
 * Error esperado del negocio: su mensaje está en español y se puede mostrar al usuario.
 * Cualquier otro error se considera inesperado y no se muestra tal cual.
 */
export class ErrorNegocio extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorNegocio";
  }
}

export const MENSAJE_SIN_PERMISO = "No tienes permiso para esta acción";
export const MENSAJE_SIN_SESION = "Tu sesión expiró. Vuelve a iniciar sesión.";

export class ErrorPermiso extends ErrorNegocio {
  constructor(mensaje: string = MENSAJE_SIN_PERMISO) {
    super(mensaje);
    this.name = "ErrorPermiso";
  }
}

export class ErrorStockInsuficiente extends ErrorNegocio {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorStockInsuficiente";
  }
}
