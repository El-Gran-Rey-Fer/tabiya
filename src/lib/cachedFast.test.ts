import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cached, cachedFast, refreshingCount } from './store';
import { putLocal, setLocalUser } from './local';

const id = <T,>(v: T) => v;
beforeEach(() => { setLocalUser('u-' + Math.random()); });

describe('cachedFast: la copia primero, la red por detrás', () => {
  it('con copia, devuelve la copia al instante y entrega lo nuevo después', async () => {
    await putLocal('k', ['viejo']);
    let release!: (v: string[]) => void;
    const slow = new Promise<string[]>((r) => { release = r; });
    const onFresh = vi.fn();
    const out = await cachedFast('k', () => slow, id, id, () => true, { onFresh });
    expect(out).toEqual(['viejo']);
    expect(onFresh).not.toHaveBeenCalled();
    expect(refreshingCount()).toBe(1);
    release(['nuevo']);
    await vi.waitFor(() => expect(onFresh).toHaveBeenCalledWith(['nuevo']));
    expect(refreshingCount()).toBe(0);
  });

  it('si lo descargado es igual a la copia, no avisa (sin repintar)', async () => {
    await putLocal('k', ['igual']);
    const onFresh = vi.fn();
    await cachedFast('k', async () => ['igual'], id, id, () => true, { onFresh });
    await vi.waitFor(() => expect(refreshingCount()).toBe(0));
    expect(onFresh).not.toHaveBeenCalled();
  });

  it('descarta lo descargado si ya no vale (se editó mientras tanto)', async () => {
    await putLocal('k', ['viejo']);
    const onFresh = vi.fn();
    await cachedFast('k', async () => ['nuevo'], id, id, () => true, { onFresh, stillValid: () => false });
    await vi.waitFor(() => expect(refreshingCount()).toBe(0));
    expect(onFresh).not.toHaveBeenCalled();
  });

  it('sin copia, espera a la red como siempre', async () => {
    const out = await cachedFast('k', async () => ['red'], id, id, () => true, { onFresh: vi.fn() });
    expect(out).toEqual(['red']);
  });
});

describe('cached con tope de espera', () => {
  it('si la red tarda más que el tope y hay copia, usa la copia', async () => {
    await putLocal('c', ['copia']);
    const slow = new Promise<string[]>((r) => setTimeout(() => r(['tarde']), 200));
    expect(await cached('c', () => slow, id, id, () => true, 20)).toEqual(['copia']);
  });

  it('si la red llega a tiempo, usa lo último', async () => {
    await putLocal('c', ['copia']);
    expect(await cached('c', async () => ['rapido'], id, id, () => true, 500)).toEqual(['rapido']);
  });
});
