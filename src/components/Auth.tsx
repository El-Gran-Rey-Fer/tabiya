import { useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { NO_AUTO } from '../lib/useSession';

export function Auth({ session }: { session: Session | null | undefined }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!supabase) return <span className="muted">Sin servidor configurado: modo local</span>;
  if (session === undefined) return null;

  if (session)
    return (
      <span className="muted">
        {session.user.email} <button onClick={() => { sessionStorage.setItem(NO_AUTO, '1'); supabase!.auth.signOut(); }}>Salir</button>
      </span>
    );

  if (sent) return <span className="muted">Te he enviado un enlace a {email}</span>;

  async function google() {
    setError(null);
    const { error } = await supabase!.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) setError(error.message);
  }

  return (
    <form
      className="auth"
      onSubmit={async (e) => {
        e.preventDefault();
        const { error } = await supabase!.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) setError(error.message);
        else setSent(true);
      }}
    >
      <input type="email" required placeholder="tu@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      <button type="submit">Entrar</button>
      <span className="muted">o</span>
      <button type="button" className="google" onClick={google}>Entrar con Google</button>
      {error && <span className="error">{error}</span>}
    </form>
  );
}
