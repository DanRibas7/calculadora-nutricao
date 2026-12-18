import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { getSupabase } from '../store/repository';
import { chooseLocalOnly, type CloudConfig } from '../store/cloudConfig';

function traduzir(msg: string): string {
  if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(msg)) return 'Confirme seu e-mail pelo link que o Supabase enviou e tente de novo.';
  if (/already registered|already exists/i.test(msg)) return 'Este e-mail já tem conta. Use "Entrar".';
  if (/password should be at least/i.test(msg)) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (/rate limit/i.test(msg)) return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
  if (/fetch|network/i.test(msg)) return 'Sem conexão com a nuvem. Confira a internet.';
  return msg;
}

/** Tela de login (e-mail e senha) usada quando a nuvem (Supabase) está ativada neste aparelho. */
export function AuthGate({ cfg, children }: { cfg: CloudConfig; children: (s: Session, logout: () => void) => ReactNode }) {
  const sb = useMemo(() => getSupabase(cfg), [cfg]);
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'entrar' | 'criar'>('criar');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [sb]);

  if (session === undefined) return <div className="min-h-screen grid place-items-center text-2xl">Carregando…</div>;
  if (session) return <>{children(session, () => void sb.auth.signOut())}</>;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    if (mode === 'entrar') {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) setMsg(traduzir(error.message));
    } else {
      const { data, error } = await sb.auth.signUp({
        email, password, options: { emailRedirectTo: location.href.split('#')[0] },
      });
      if (error) setMsg(traduzir(error.message));
      else if (!data.session) {
        setMsg('Conta criada! Abra o e-mail que o Supabase enviou, clique no link de confirmação e depois entre aqui.');
        setMode('entrar');
      }
    }
    setBusy(false);
  }

  return (
    <div className="min-h-screen grid place-items-center p-4 bg-brown-700">
      <form onSubmit={submit} className="card w-full max-w-md space-y-4">
        <div className="text-center">
          <img src="icon-192.png" alt="" className="w-20 h-20 mx-auto" />
          <h1 className="text-3xl font-extrabold text-brown-800 mt-2">Precificação de Produtos</h1>
          <p className="text-brown-600 text-lg">Dados na nuvem — {mode === 'entrar' ? 'entre na sua conta' : 'crie sua conta'}</p>
        </div>
        <div className="flex rounded-2xl bg-cream-100 p-1" role="tablist">
          {(['criar', 'entrar'] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setMsg(''); }}
              className={`flex-1 px-4 py-2.5 rounded-xl text-lg font-bold ${mode === m ? 'bg-white shadow text-brown-900' : 'text-brown-600'}`}>
              {m === 'criar' ? 'Criar conta' : 'Entrar'}
            </button>
          ))}
        </div>
        <div><label className="label" htmlFor="em">E-mail</label><input id="em" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></div>
        <div>
          <label className="label" htmlFor="pw">Senha</label>
          <input id="pw" className="input" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'} />
          {mode === 'criar' && <p className="hint">Pelo menos 6 caracteres. Use a mesma conta em todos os aparelhos.</p>}
        </div>
        {msg && <p role="alert" className="rounded-2xl bg-cream-100 p-3 text-lg">{msg}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Aguarde…' : mode === 'entrar' ? 'Entrar' : 'Criar conta'}</button>
        <div className="border-t border-cream-200 pt-4 text-center">
          <button type="button" className="text-lg underline text-brown-700" onClick={() => { chooseLocalOnly(); location.reload(); }}>
            Não usar a nuvem — guardar os dados só neste aparelho
          </button>
        </div>
      </form>
    </div>
  );
}
