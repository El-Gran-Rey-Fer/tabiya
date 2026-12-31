import { describe, expect, it } from 'vitest';
import { alreadyImported, planStudyImport } from './partnerImport';

const labels = { white: 'blancas', black: 'negras' } as const;
const chapter = (name: string, orientation: string, moves: string) =>
  `[Event "Estudio: ${name}"]\n[ChapterName "${name}"]\n[Orientation "${orientation}"]\n\n${moves} *\n`;

describe('planStudyImport', () => {
  it('un estudio con un solo color da un repertorio con el título del curso', () => {
    const pgn = chapter('A', 'white', '1. e4 e5 2. Nf3 Nc6') + '\n' + chapter('B', 'white', '1. e4 c5 2. Nf3 d6');
    const plan = planStudyImport(pgn, 'Curso', labels);
    expect(plan).toHaveLength(1);
    expect(plan[0].name).toBe('Curso');
    expect(plan[0].color).toBe('white');
  });

  it('si mezcla colores, hace uno por color con el color en el nombre', () => {
    const pgn = chapter('A', 'white', '1. e4 e5 2. Nf3 Nc6') + '\n' + chapter('B', 'black', '1. d4 d5 2. c4 e6');
    const plan = planStudyImport(pgn, 'Curso', labels);
    expect(plan.map((p) => p.name).sort()).toEqual(['Curso (blancas)', 'Curso (negras)']);
  });
});

describe('alreadyImported', () => {
  it('reconoce el nombre y sus versiones por color, sin distinguir mayúsculas', () => {
    expect(alreadyImported('Curso', ['otro', 'curso '])).toBe(true);
    expect(alreadyImported('Curso', ['Curso (negras)'])).toBe(true);
    expect(alreadyImported('Curso', ['Curso avanzado', 'Cursos'])).toBe(false);
  });
});
