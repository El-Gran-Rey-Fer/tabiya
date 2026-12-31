import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchCourse } from './catalog';

const maybeSingle = vi.fn();
const eq = vi.fn(() => ({ maybeSingle }));
vi.mock('./supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq }) }) } }));

describe('fetchCourse', () => {
  beforeEach(() => vi.clearAllMocks());

  it('pide el curso por el id del estudio, sin el capítulo del enlace', async () => {
    maybeSingle.mockResolvedValue({ data: { pgn: '1. e4 *' }, error: null });
    await expect(fetchCourse('abcdefgh/ijklmnop')).resolves.toBe('1. e4 *');
    expect(eq).toHaveBeenCalledWith('study', 'abcdefgh');
  });

  it('si el curso no está cargado, lo dice', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(fetchCourse('abcdefgh')).rejects.toThrow('todavía no está disponible');
  });
});
