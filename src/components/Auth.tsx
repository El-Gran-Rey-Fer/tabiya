import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export function Auth() {
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabase) return <span className="muted">Sin servidor configurado: modo local</span>;

  if (session)
    return (
      <span>
        {session.user.email}{' '}
        <button onClick={() => supabase!.auth.signOut()}>Salir</button>
      </span>
    );

  if (sent) return <span className="muted">Te he enviado un enlace a {email}</span>;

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
      {error && <span className="error">{error}</span>}
    </form>
  );
}
