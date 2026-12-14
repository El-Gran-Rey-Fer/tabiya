/** ¿Sigue visible el tablero? Solo cuenta si queda algo más que una franja de 120 px bajo la parte alta. */
export function boardInView(rect: { top: number; bottom: number }, vh: number): boolean {
  return rect.bottom > 120 && rect.top < vh;
}
