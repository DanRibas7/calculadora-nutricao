import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { StoreProvider } from './store/Store';
import { LocalRepository, SupabaseRepository, getSupabase, supabaseConfigured } from './store/repository';
import { AuthGate } from './components/AuthGate';

function LocalApp() {
  const repo = useMemo(() => new LocalRepository(), []);
  return <StoreProvider repo={repo}><App /></StoreProvider>;
}

function CloudStore({ userId, onLogout }: { userId: string; onLogout: () => void }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const repo = useMemo(() => new SupabaseRepository(getSupabase()), [userId]);
  return <StoreProvider repo={repo}><App onLogout={onLogout} /></StoreProvider>;
}

function CloudApp() {
  return (
    <AuthGate>
      {(session, logout) => (
        <CloudStore key={session.user.id} userId={session.user.id} onLogout={logout} />
      )}
    </AuthGate>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>{supabaseConfigured() ? <CloudApp /> : <LocalApp />}</StrictMode>,
);

// Registra o service worker (app instalável e funcionando offline) só na versão publicada.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  });
}
