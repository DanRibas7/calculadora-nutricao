import { useState } from 'react';
import schemaSql from '../../supabase/schema.sql?raw';
import { useStore } from '../store/Store';
import { LocalRepository } from '../store/repository';
import { chooseLocalOnly, connectLink, getCloudConfig, normalizeUrl, saveCloudConfig, testConnection } from '../store/cloudConfig';
import { useConfirm } from './ui';

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name;
  a.click();
}

/** Configuração opcional da nuvem (Supabase): cada aparelho escolhe se usa ou não. */
export function CloudSection() {
  const { db, mode, account, toast } = useStore();
  const { confirm, dialog } = useConfirm();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [migrate, setMigrate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copyBack, setCopyBack] = useState(true);
  const appUrl = location.href.split('#')[0];

  async function activate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const u = normalizeUrl(url);
    const res = await testConnection(u, key.trim());
    setBusy(false);
    if (!res.ok) return setError(res.message);
    saveCloudConfig({ url: u, anonKey: key.trim(), migrateLocal: migrate });
    location.reload();
  }

  async function disconnect() {
    const ok = await confirm(
      'Voltar a usar só este aparelho',
      <>Este aparelho deixará de usar a nuvem. {copyBack ? 'Os dados da nuvem serão copiados para este aparelho.' : 'Os dados que já estavam neste aparelho voltam a ser usados.'} Os dados na nuvem continuam guardados e você pode voltar a entrar quando quiser.</>,
      'Sim, usar só este aparelho',
    );
    if (!ok) return;
    if (copyBack) await new LocalRepository().replaceAll(db);
    chooseLocalOnly();
    account?.logout();
    setTimeout(() => location.reload(), 300);
  }

  if (mode === 'supabase') {
    return (
      <section className="card space-y-4">
        <h2 className="text-xl font-extrabold text-brown-800">☁️ Dados na nuvem — ativado</h2>
        <p className="text-lg">
          Os dados estão guardados no Supabase e aparecem em todos os aparelhos que entrarem com a mesma conta.
        </p>
        <div className="rounded-2xl bg-cream-100 p-4 text-lg space-y-1 break-all">
          <div><strong>Conta:</strong> {account?.email}</div>
          <div><strong>Banco:</strong> {account?.url}</div>
        </div>
        <div className="space-y-2">
          <h3 className="text-lg font-extrabold">Usar em outro aparelho</h3>
          <p className="text-lg">Abra este link no outro aparelho (mande por WhatsApp ou e-mail para você mesmo) e entre com a mesma conta.</p>
          <div className="flex flex-wrap gap-3">
            <button className="btn-primary" onClick={async () => {
              const cfg = getCloudConfig();
              if (cfg) toast((await copy(connectLink(cfg))) ? 'Link copiado. Abra-o no outro aparelho.' : 'Não foi possível copiar o link.');
            }}>🔗 Copiar link para outro aparelho</button>
            <button className="btn-secondary" onClick={() => account?.logout()}>Sair da conta</button>
          </div>
        </div>
        <div className="border-t border-cream-200 pt-4 space-y-3">
          <h3 className="text-lg font-extrabold">Não quer mais usar a nuvem neste aparelho?</h3>
          <label className="flex items-center gap-3 text-lg cursor-pointer">
            <input type="checkbox" className="w-6 h-6 accent-leaf-600" checked={copyBack} onChange={(e) => setCopyBack(e.target.checked)} />
            Copiar os dados da nuvem para este aparelho
          </label>
          <button className="btn-secondary" onClick={disconnect}>Usar só este aparelho</button>
        </div>
        {dialog}
      </section>
    );
  }

  return (
    <section className="card space-y-4">
      <h2 className="text-xl font-extrabold text-brown-800">☁️ Dados na nuvem (opcional)</h2>
      <p className="text-lg">
        Hoje os dados ficam salvos <strong>só neste aparelho</strong>. Se quiser usar os mesmos dados no computador, no celular
        e no tablet, ative a nuvem com o <strong>Supabase</strong> (serviço gratuito para este uso). Se não precisar, não faça nada:
        o aplicativo continua funcionando normalmente.
      </p>
      {!open ? (
        <button className="btn-brown" onClick={() => setOpen(true)}>Quero usar a nuvem</button>
      ) : (
        <form onSubmit={activate} className="space-y-5">
          <ol className="space-y-5 text-lg">
            <li className="rounded-2xl bg-cream-100 p-4">
              <strong>1. Crie a conta e o projeto.</strong> Entre em{' '}
              <a className="underline text-leaf-700 font-bold" href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">supabase.com</a>,
              crie uma conta grátis e clique em <em>New project</em>. Escolha um nome (ex.: padaria) e uma senha para o banco
              (guarde-a, mas ela não é usada aqui). Aguarde o projeto ficar pronto.
            </li>
            <li className="rounded-2xl bg-cream-100 p-4 space-y-3">
              <div><strong>2. Crie as tabelas.</strong> No projeto, abra <em>SQL Editor</em>, cole o script abaixo e clique em <em>Run</em>.</div>
              <div className="flex flex-wrap gap-3">
                <button type="button" className="btn-secondary btn-sm" onClick={async () => toast((await copy(schemaSql)) ? 'Script copiado. Cole no SQL Editor.' : 'Não foi possível copiar; use "Baixar script".', 'ok')}>📋 Copiar script</button>
                <button type="button" className="btn-secondary btn-sm" onClick={() => download('precificacao-supabase.sql', schemaSql)}>⬇️ Baixar script</button>
              </div>
            </li>
            <li className="rounded-2xl bg-cream-100 p-4 space-y-3">
              <div>
                <strong>3. Informe o endereço do app.</strong> Em <em>Authentication → URL Configuration</em>, coloque em <em>Site URL</em> o
                endereço abaixo e salve (é para onde o link de confirmação do e-mail leva).
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <code className="rounded-xl bg-white px-3 py-2 break-all text-base">{appUrl}</code>
                <button type="button" className="btn-secondary btn-sm" onClick={async () => toast((await copy(appUrl)) ? 'Endereço copiado.' : 'Copie o endereço manualmente.')}>📋 Copiar</button>
              </div>
            </li>
            <li className="rounded-2xl bg-cream-100 p-4 space-y-3">
              <div>
                <strong>4. Copie o endereço e a chave do projeto.</strong> Clique em <em>Connect</em> no topo do projeto (ou em
                <em> Project Settings → API</em>) e copie a <em>Project URL</em> e a chave <em>anon public</em> (ou <em>publishable</em>).
                Essa chave é pública: a proteção dos dados vem do login.
              </div>
              <div>
                <label className="label" htmlFor="sb-url">Project URL</label>
                <input id="sb-url" className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://abcdefgh.supabase.co" autoComplete="off" required />
              </div>
              <div>
                <label className="label" htmlFor="sb-key">Chave anon public</label>
                <input id="sb-key" className="input font-mono text-base" value={key} onChange={(e) => setKey(e.target.value)} placeholder="eyJhbGciOi…" autoComplete="off" required />
              </div>
            </li>
          </ol>
          <label className="flex items-center gap-3 text-lg cursor-pointer">
            <input type="checkbox" className="w-6 h-6 accent-leaf-600" checked={migrate} onChange={(e) => setMigrate(e.target.checked)} />
            Levar os dados que já estão neste aparelho para a nuvem
          </label>
          <p className="hint -mt-3">Isso acontece só se a conta na nuvem ainda estiver vazia. Sem esta opção, a conta nova começa com os exemplos.</p>
          {error && <p role="alert" className="rounded-2xl bg-red-50 border-2 border-red-200 text-red-800 p-4 text-lg">{error}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Cancelar</button>
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Testando…' : '✅ Testar e ativar a nuvem'}</button>
          </div>
          <p className="text-brown-600">Depois de ativar, o app pede para criar a conta (e-mail e senha). Para os outros aparelhos, depois de entrar, use o botão “Copiar link para outro aparelho” que aparecerá aqui.</p>
        </form>
      )}
      {dialog}
    </section>
  );
}
