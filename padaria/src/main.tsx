import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { StoreProvider } from './store/Store';
import { LocalRepository, SupabaseRepository, getSupabase } from './store/repository';
import { AuthGate } from './components/AuthGate';
import { applyConnectLinkFromLocation, getCloudConfig, markMigrated, type CloudConfig } from './store/cloudConfig';
import { buildSeed } from './data/seed';

function LocalApp() {
  const repo = useMemo(() => new LocalRepository(), []);
  return <StoreProvider repo={repo}><App /></StoreProvider>;
}

function CloudStore({ cfg, userId, email, onLogout }: { cfg: CloudConfig; userId: string; email: string; onLogout: () => void }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const repo = useMemo(() => new SupabaseRepository(getSupabase(cfg)), [userId]);
  // Conta nova (nuvem vazia): leva os dados deste aparelho, se o usuário pediu; senão, exemplos.
  const firstRun = () => {
    const local = cfg.migrateLocal ? new LocalRepository().read() : null;
    return local && local.categories.length ? local : buildSeed();
  };
  return (
    <StoreProvider repo={repo} firstRun={firstRun} onFirstRun={markMigrated} account={{ email, url: cfg.url, logout: onLogout }}>
      <App />
    </StoreProvider>
  );
}

function CloudApp({ cfg }: { cfg: CloudConfig }) {
  return (
    <AuthGate cfg={cfg}>
      {(session, logout) => (
        <CloudStore key={session.user.id} cfg={cfg} userId={session.user.id} email={session.user.email ?? ''} onLogout={logout} />
      )}
    </AuthGate>
  );
}

applyConnectLinkFromLocation();
const cloud = getCloudConfig();
createRoot(document.getElementById('root')!).render(
  <StrictMode>{cloud ? <CloudApp cfg={cloud} /> : <LocalApp />}</StrictMode>,
);

// Registra o service worker (app instalável e funcionando offline) só na versão publicada.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  });
}
