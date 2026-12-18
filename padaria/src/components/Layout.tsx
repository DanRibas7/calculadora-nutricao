import { useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useStore } from '../store/Store';
import { InstallButton } from './InstallButton';

export const NAV = [
  { to: '/', icon: '🏠', label: 'Painel' },
  { to: '/revenda', icon: '🛒', label: 'Revenda' },
  { to: '/ingredientes', icon: '🧂', label: 'Ingredientes' },
  { to: '/receitas', icon: '🎂', label: 'Receitas' },
  { to: '/precos', icon: '🏷️', label: 'Lista de preços' },
  { to: '/atualizar', icon: '💲', label: 'Atualizar valores' },
  { to: '/historico', icon: '📈', label: 'Histórico' },
  { to: '/configuracoes', icon: '⚙️', label: 'Configurações' },
];

export function Layout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { mode, account } = useStore();
  const loc = useLocation();

  const nav = (
    <nav className="flex flex-col gap-1.5" aria-label="Menu principal">
      {NAV.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.to === '/'}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-2xl px-4 py-3 text-lg font-bold transition-colors ${
              isActive ? 'bg-cream-100 text-brown-900' : 'text-cream-100 hover:bg-brown-600'
            }`}
        >
          <span className="text-2xl w-8 text-center" aria-hidden>{n.icon}</span>
          {n.label}
        </NavLink>
      ))}
    </nav>
  );

  const footer = (
    <div className="mt-auto pt-6 text-cream-200 text-sm space-y-3">
      <InstallButton className="btn w-full bg-leaf-600 hover:bg-leaf-700 text-white" />
      <div className="flex items-center gap-2">
        <span className={`inline-block w-2.5 h-2.5 rounded-full ${mode === 'supabase' ? 'bg-leaf-500' : 'bg-cream-300'}`} />
        {mode === 'supabase' ? 'Dados na nuvem' : 'Dados salvos neste aparelho'}
      </div>
      {account && <div className="break-all">{account.email}</div>}
      {account && <button className="underline text-cream-100" onClick={account.logout}>Sair da conta</button>}
    </div>
  );

  return (
    <div className="min-h-screen lg:flex">
      {/* Barra lateral (computador) */}
      <aside className="hidden lg:flex lg:flex-col w-72 shrink-0 bg-brown-700 text-white p-5 sticky top-0 h-screen overflow-y-auto print:hidden">
        <Brand />
        <div className="mt-6">{nav}</div>
        {footer}
      </aside>

      {/* Topo (celular/tablet) */}
      <header className="lg:hidden sticky top-0 z-30 bg-brown-700 text-white px-4 py-3 flex items-center justify-between print:hidden">
        <Brand small />
        <button className="btn bg-brown-600 text-white min-h-[48px] px-4 shrink-0 whitespace-nowrap" onClick={() => setOpen(true)} aria-label="Abrir menu" aria-expanded={open}>
          ☰ Menu
        </button>
      </header>
      {open && (
        <div className="lg:hidden fixed inset-0 z-40 bg-brown-900/50 print:hidden" onClick={() => setOpen(false)}>
          <div className="absolute right-0 top-0 h-full w-80 max-w-[85vw] bg-brown-700 p-5 flex flex-col overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <Brand small />
              <button className="btn bg-brown-600 text-white min-h-[44px] px-4" onClick={() => setOpen(false)} aria-label="Fechar menu">✕</button>
            </div>
            {nav}
            {footer}
          </div>
        </div>
      )}

      <main key={loc.pathname} className="flex-1 min-w-0 px-4 sm:px-6 lg:px-10 py-6 lg:py-10 max-w-[1400px] print:p-0">
        {children}
      </main>
    </div>
  );
}

function Brand({ small = false }: { small?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className={`${small ? 'w-11 h-11 text-2xl' : 'w-14 h-14 text-3xl'} rounded-2xl bg-cream-100 grid place-items-center shrink-0`} aria-hidden>🥖</div>
      <div className="leading-tight">
        <div className={`${small ? 'text-lg' : 'text-xl'} font-extrabold text-white`}>Precificação de Produtos</div>
        <div className="text-cream-200 text-sm font-semibold">Padaria</div>
      </div>
    </div>
  );
}
