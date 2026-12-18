import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { applyChange, type Change } from '../lib/ops';
import type { Database, Settings } from '../lib/types';
import { buildSeed, categoriesOnly } from '../data/seed';
import type { Repository } from './repository';

interface StoreValue {
  db: Database;
  mode: Repository['mode'];
  /** Executa uma operação de negócio; grava no banco e atualiza a tela. Lança erro amigável se inválida. */
  run: (op: (db: Database) => Change) => Promise<void>;
  saveSettings: (s: Settings) => Promise<void>;
  resetTo: (kind: 'exemplos' | 'vazio') => Promise<void>;
  importDb: (db: Database) => Promise<void>;
  toast: (msg: string, kind?: 'ok' | 'erro') => void;
}

const Ctx = createContext<StoreValue | null>(null);

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore fora do StoreProvider');
  return v;
}

interface Toast { id: number; msg: string; kind: 'ok' | 'erro' }

export function StoreProvider({ repo, children }: { repo: Repository; children: ReactNode }) {
  const [db, setDb] = useState<Database | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dbRef = useRef<Database | null>(null);
  dbRef.current = db;

  const toast = useCallback((msg: string, kind: 'ok' | 'erro' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'erro' ? 6000 : 3500);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        let loaded = await repo.load();
        if (!loaded) {
          // Primeiro uso: carrega exemplos para demonstrar o funcionamento.
          loaded = buildSeed();
          await repo.replaceAll(loaded);
        }
        setDb(loaded);
      } catch (e) {
        setLoadError((e as Error).message);
      }
    })();
  }, [repo]);

  const run = useCallback(async (op: (db: Database) => Change) => {
    const current = dbRef.current!;
    const change = op(current); // erros de validação sobem antes de gravar
    await repo.commit(change);
    const next = applyChange(current, change);
    dbRef.current = next;
    setDb(next);
  }, [repo]);

  const saveSettings = useCallback(async (s: Settings) => {
    await repo.saveSettings(s);
    setDb((d) => (d ? { ...d, settings: s } : d));
  }, [repo]);

  const importDb = useCallback(async (next: Database) => {
    await repo.replaceAll(next);
    setDb(next);
  }, [repo]);

  const resetTo = useCallback(async (kind: 'exemplos' | 'vazio') => {
    await importDb(kind === 'exemplos' ? buildSeed() : categoriesOnly());
  }, [importDb]);

  const value = useMemo(
    () => (db ? { db, mode: repo.mode, run, saveSettings, resetTo, importDb, toast } : null),
    [db, repo.mode, run, saveSettings, resetTo, importDb, toast],
  );

  if (loadError) {
    return (
      <div className="min-h-screen grid place-items-center p-6">
        <div className="card max-w-lg">
          <h1 className="text-2xl font-bold text-red-700">Não foi possível carregar os dados</h1>
          <p className="mt-3 text-lg">{loadError}</p>
          <button className="btn-primary mt-5" onClick={() => location.reload()}>Tentar novamente</button>
        </div>
      </div>
    );
  }
  if (!value) {
    return <div className="min-h-screen grid place-items-center text-2xl text-brown-700">Carregando…</div>;
  }
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 print:hidden" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`rounded-2xl px-5 py-4 text-lg shadow-lg text-white ${t.kind === 'ok' ? 'bg-leaf-700' : 'bg-red-700'}`}>
            {t.msg}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
