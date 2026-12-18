import { useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { getSupabase } from '../store/repository';

/** Tela de login (e-mail e senha) usada quando o Supabase está configurado. */
export function AuthGate({ children }: { children: (s: Session, logout: () => void) => ReactNode }) {
  const sb = getSupabase();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'entrar' | 'criar'>('entrar');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [sb]);

  if (session === undefined) return <div className="min-h-screen grid place-items-center text-2xl">Carregando…</div>;
  if (session) return <>{children(session, () => sb.auth.signOut())}</>;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    const { error } = mode === 'entrar'
      ? await sb.auth.signInWithPassword({ email, password })
      : await sb.auth.signUp({ email, password });
    setBusy(false);
    if (error) setMsg(error.message);
    else if (mode === 'criar') setMsg('Conta criada! Se for pedido, confirme pelo link enviado ao seu e-mail e depois entre.');
  }

  return (
    <div className="min-h-screen grid place-items-center p-4 bg-brown-700">
      <form onSubmit={submit} className="card w-full max-w-md space-y-4">
        <div className="text-center">
          <div className="text-6xl" aria-hidden>🥖</div>
          <h1 className="text-3xl font-extrabold text-brown-800 mt-2">Precificação de Produtos</h1>
          <p className="text-brown-600">{mode === 'entrar' ? 'Entre para acessar seus dados' : 'Crie sua conta'}</p>
        </div>
        <div><label className="label" htmlFor="em">E-mail</label><input id="em" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></div>
        <div><label className="label" htmlFor="pw">Senha</label><input id="pw" className="input" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'} /></div>
        {msg && <p role="alert" className="rounded-2xl bg-cream-100 p-3 text-lg">{msg}</p>}
        <button className="btn-primary w-full" disabled={busy}>{mode === 'entrar' ? 'Entrar' : 'Criar conta'}</button>
        <button type="button" className="w-full text-lg underline text-brown-700" onClick={() => setMode(mode === 'entrar' ? 'criar' : 'entrar')}>
          {mode === 'entrar' ? 'Ainda não tem conta? Criar conta' : 'Já tenho conta. Entrar'}
        </button>
      </form>
    </div>
  );
}
