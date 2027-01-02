/** Número de la PR de un mensaje de commit de squash: "Título (#178)" o "Título (PR 179)". */
export function numeroDePr(mensaje: string): string | undefined {
  return mensaje.split('\n')[0].match(/\((?:#|PR )(\d+)\)\s*$/)?.[1]
}
