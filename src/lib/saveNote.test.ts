import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: { op: string; args: unknown[] }[] = [];
vi.mock('./supabase', () => {
  const chain = (op: string, args: unknown[]) => {
    calls.push({ op, args });
    const q: Record<string, unknown> = {
      eq: (...a: unknown[]) => { calls.push({ op: 'eq', args: a }); return q; },
      then: (ok: (v: { error: null }) => unknown) => Promise.resolve({ error: null }).then(ok),
    };
    return q;
  };
  return { supabase: { from: (table: string) => ({
    delete: () => chain(`delete ${table}`, []),
    upsert: (...a: unknown[]) => chain(`upsert ${table}`, a),
  }) } };
});

import { noteRowOf, saveNote } from './store';

beforeEach(() => { calls.length = 0; });

describe('saveNote', () => {
  it('con texto o formas, hace upsert que pisa (sin ignorar duplicados) con el texto recortado', async () => {
    await saveNote('r1', 'epd1', { text: '  Plan.  ', shapes: [{ orig: 'e4', brush: 'green' }] });
    expect(calls).toHaveLength(1);
    expect(calls[0].op).toBe('upsert position_notes');
    const [row, opts] = calls[0].args as [Record<string, unknown>, Record<string, unknown>];
    expect(row).toMatchObject({ repertoire_id: 'r1', epd: 'epd1', comment: 'Plan.', shapes: [{ orig: 'e4', brush: 'green' }] });
    expect(typeof row.updated_at).toBe('string');
    expect(opts).toEqual({ onConflict: 'repertoire_id,epd' });
  });

  it('una nota vacía borra la fila por repertorio y posición', async () => {
    await saveNote('r1', 'epd1', { text: '   ', shapes: [] });
    expect(calls.map((c) => c.op)).toEqual(['delete position_notes', 'eq', 'eq']);
    expect(calls.slice(1).map((c) => c.args)).toEqual([['repertoire_id', 'r1'], ['epd', 'epd1']]);
  });
});

describe('noteRowOf', () => {
  it('pone la fecha de ahora en ISO', () => {
    expect(noteRowOf('r', 'e', { text: 'x', shapes: [] }, new Date('2026-12-20T10:00:00Z')).updated_at).toBe('2026-12-20T10:00:00.000Z');
  });
});
