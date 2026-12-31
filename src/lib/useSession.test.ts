import { AuthApiError, AuthRetryableFetchError, type Session } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { decideSession } from './useSession';

const last = { id: 'u1' };
const session = { user: { id: 'u1' } } as Session;
const sinRed = new AuthRetryableFetchError('Failed to fetch', 0);

describe('decideSession', () => {
  it('con sesión, sesión', () => expect(decideSession(session, last, { error: null }, true)).toBe('sesion'));
  it('wifi sin internet: se sigue con la copia', () => {
    expect(decideSession(null, last, { error: sinRed }, true)).toBe('copia');
    expect(decideSession(null, last, { error: new AuthRetryableFetchError('upstream', 503) }, true)).toBe('copia');
    expect(decideSession(null, last, { error: null }, false)).toBe('copia');
  });
  it('un aviso vacío de Supabase no saca de la cuenta', () => expect(decideSession(null, last, { event: 'INITIAL_SESSION' }, true)).toBe('nada'));
  it('salir, o una sesión que el servidor da por acabada, sí', () => {
    expect(decideSession(null, last, { event: 'SIGNED_OUT' }, false)).toBe('fuera');
    expect(decideSession(null, last, { error: new AuthApiError('Invalid Refresh Token', 400, 'refresh_token_not_found') }, true)).toBe('fuera');
    expect(decideSession(null, last, { error: null }, true)).toBe('fuera');
  });
  it('sin haber entrado nunca, a la pantalla de entrada', () => expect(decideSession(null, null, { error: sinRed }, true)).toBe('fuera'));
});
