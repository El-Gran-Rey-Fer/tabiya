import { Trans, useTranslation } from 'react-i18next';
import { useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { NO_AUTO } from '../lib/useSession';
import { EnlaceLegal } from './Legal';

/** Email de la sesión y botón Salir, en la cabecera. */
/** Cerrar sesión (y no volver a entrar solo con la cuenta de prueba). */
export function signOut() {
  sessionStorage.setItem(NO_AUTO, '1');
  supabase!.auth.signOut();
}

export function SessionBadge({ session }: { session: Session }) {
  const { t } = useTranslation();
  return (
    <span className="muted">
      {session.user.email}{' '}
      <button onClick={signOut}>{t('comun.cerrarSesion')}</button>
    </span>
  );
}

/** Pantalla de entrada: Google o enlace por email. */
export function Login({ onTryLocal }: { onTryLocal: () => void }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function google() {
    setError(null);
    const { error } = await supabase!.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) setError(error.message);
  }

  async function magicLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase!.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <div className="login">
      <div className="login-card">
        <img className="login-logo" src="/logo.png" alt="Mate en Dos" />
        <h1 className="login-title">Tabiya</h1>
        <p className="login-tagline">{t('login.tagline')}</p>

        {sent ? (
          <div className="login-sent">
            <p><Trans i18nKey="login.enviado" values={{ email: email.trim() }} components={{ strong: <strong /> }} /></p>
            <p className="muted">{t('login.abrelo')}</p>
            <button className="link" onClick={() => setSent(false)}>{t('login.otroEmail')}</button>
          </div>
        ) : (
          <>
            <button className="google login-btn" onClick={google}>
              <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/>
                <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/>
                <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.9-6.1z"/>
                <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/>
              </svg>
              {t('login.google')}
            </button>
            <div className="login-or"><span>{t('login.oEmail')}</span></div>
            <form className="login-form" onSubmit={magicLink}>
              <input type="email" required autoComplete="email" placeholder={t('login.placeholder')} value={email} onChange={(e) => setEmail(e.target.value)} />
              <button type="submit" className="primary login-btn" disabled={busy}>{busy ? t('login.enviando') : t('login.enviarEnlace')}</button>
            </form>
            <p className="muted login-note">{t('login.sinContrasenas')}</p>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </div>
      <button className="link login-local" onClick={onTryLocal}>{t('login.probar')}</button>
      <p className="muted login-legal"><EnlaceLegal pagina="privacy" /> · <EnlaceLegal pagina="legal" /></p>
    </div>
  );
}
