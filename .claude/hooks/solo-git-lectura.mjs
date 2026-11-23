// Hook PreToolUse del subagente code-reviewer: solo permite `git diff` y `git status`.
// Lee el evento por stdin y responde con permissionDecision "allow" o "deny".
import { readFileSync } from "node:fs";

function responder(decision, motivo) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: decision, permissionDecisionReason: motivo },
    }),
  );
  process.exit(0);
}

let evento;
try {
  evento = JSON.parse(readFileSync(0, "utf8"));
} catch {
  responder("deny", "No se pudo leer la petición del hook");
}

if (evento.tool_name !== "Bash") process.exit(0); // sin decisión para otras herramientas

const comando = String(evento.tool_input?.command ?? "").trim();
const permitido = /^git\s+(diff|status)(\s|$)/.test(comando);
// Nada de encadenar, redirigir ni sustituir comandos.
const metacaracteres = /[;&|`$<>\n\r(){}\\]/.test(comando);
// Opciones de git que escriben archivos o ejecutan programas externos.
const opcionesPeligrosas = /(^|\s)(--output(=|\s|$)|--ext-diff|--textconv|-c\s|--config|--exec|-o\s)/.test(comando);

if (permitido && !metacaracteres && !opcionesPeligrosas) {
  responder("allow", "git diff / git status de solo lectura");
}
responder("deny", "El subagente code-reviewer solo puede ejecutar `git diff` o `git status`, sin redirecciones ni opciones que escriban archivos");
