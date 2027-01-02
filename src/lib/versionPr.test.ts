import { describe, expect, it } from 'vitest'
import { numeroDePr } from './versionPr'

describe('numeroDePr', () => {
  it('lee el formato (#N) de las PR 175 a 178', () => {
    expect(numeroDePr('Inicio: tus errores más repetidos (#177)')).toBe('177')
  })
  it('lee el formato (PR N) de las PR 179 y 180', () => {
    expect(numeroDePr('Estadísticas: evolución, Estudio e Inicio (PR 180)')).toBe('180')
  })
  it('ignora el cuerpo del mensaje y no inventa número', () => {
    expect(numeroDePr('Cambio sin número\n\n(#5)')).toBeUndefined()
    expect(numeroDePr('Cambio sin número')).toBeUndefined()
  })
})
