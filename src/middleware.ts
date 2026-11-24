import { NextResponse, type NextRequest } from "next/server";

/**
 * Solo una comodidad: si no hay cookie de sesión, manda al inicio de sesión.
 * NO es una verificación de seguridad (corre en el runtime edge, sin base de datos).
 * La sesión y el rol se verifican en cada página y en cada server action.
 */
export function middleware(request: NextRequest) {
  // Las server actions no se redirigen: `ejecutarAccion` valida la sesión en el servidor y responde
  // "Tu sesión expiró…". Redirigirlas haría que el navegador reciba HTML y muestre un error genérico.
  if (request.method === "POST" && request.headers.has("next-action")) return NextResponse.next();
  if (!request.cookies.has("bodeguita_sesion")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|_next/static|_next/image|favicon.ico).*)"],
};
