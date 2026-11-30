// Hook UserPromptSubmit: avisa cuando la conversación pasa de UMBRAL tokens.
// Nunca rompe el envío: todo en try/catch y salida siempre 0.
import { readFileSync } from "node:fs";

const UMBRAL = 150000;

try {
  const entrada = JSON.parse(readFileSync(0, "utf8"));
  const lineas = readFileSync(entrada.transcript_path, "utf8").split("\n");
  for (let i = lineas.length - 1; i >= 0; i--) {
    if (!lineas[i].trim()) continue;
    let obj;
    try {
      obj = JSON.parse(lineas[i]);
    } catch {
      continue;
    }
    if (obj.type !== "assistant" || obj.isSidechain === true) continue;
    const u = obj.message?.usage;
    if (!u) continue;
    const total =
      (u.input_tokens ?? 0) +
      (u.cache_read_input_tokens ?? 0) +
      (u.cache_creation_input_tokens ?? 0);
    if (total > UMBRAL) {
      console.log(
        `AVISO DE CONSUMO: esta conversación ocupa unos ${Math.round(total / 1000)}k tokens y cada paso los relee enteros. Empieza tu respuesta diciéndole a Fer, en una línea, que conviene compactar (/compact) o seguir en una sesión nueva con un resumen en la bitácora.`,
      );
    }
    break;
  }
} catch {
  // Silencio: no debe bloquear el envío.
}
process.exit(0);
