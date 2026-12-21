import { describe, expect, it, vi } from 'vitest';
import { isTimeoutError, loadWithRetry } from './loadRetry';

describe('isTimeoutError', () => {
  it('reconoce los fallos por tiempo y no los demás', () => {
    expect(isTimeoutError(new Error('canceling statement due to statement timeout'))).toBe(true);
    expect(isTimeoutError({ message: '57014' })).toBe(true);
    expect(isTimeoutError(new Error('Failed to fetch'))).toBe(false);
    expect(isTimeoutError(new Error('boom'))).toBe(false);
  });
});

describe('loadWithRetry', () => {
  it('reintenta una vez tras el retardo si falla por tiempo', async () => {
    const load = vi.fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('statement timeout'))
      .mockResolvedValueOnce('ok');
    const wait = vi.fn(() => Promise.resolve());
    await expect(loadWithRetry(load, 2000, wait)).resolves.toBe('ok');
    expect(load).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledWith(2000);
  });

  it('no reintenta más de una vez', async () => {
    const load = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('statement timeout'));
    await expect(loadWithRetry(load, 0, () => Promise.resolve())).rejects.toThrow('statement timeout');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('un error que no es de tiempo sale sin reintento', async () => {
    const load = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('boom'));
    const wait = vi.fn(() => Promise.resolve());
    await expect(loadWithRetry(load, 2000, wait)).rejects.toThrow('boom');
    expect(load).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
  });
});
