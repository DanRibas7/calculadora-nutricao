// Escolha do usuário entre guardar os dados só neste aparelho ou na nuvem (Supabase).
// Fica salva no próprio aparelho, então cada aparelho escolhe o seu modo.
import { createClient } from '@supabase/supabase-js';

export interface CloudConfig {
  url: string;
  anonKey: string;
  /** Na primeira entrada com a nuvem vazia, envia os dados que já estão neste aparelho. */
  migrateLocal: boolean;
}

type Stored = { mode: 'local' } | ({ mode: 'cloud' } & CloudConfig);

const KEY = 'padaria-precificacao:cloud';

function read(): Stored | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

/** Configuração ativa da nuvem, ou null para usar só este aparelho. */
export function getCloudConfig(): CloudConfig | null {
  const s = read();
  if (s?.mode === 'cloud') return { url: s.url, anonKey: s.anonKey, migrateLocal: s.migrateLocal };
  if (s?.mode === 'local') return null;
  // Sem escolha salva: usa a configuração da publicação (variáveis VITE_), se houver.
  const url = import.meta.env?.VITE_SUPABASE_URL;
  const anonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY;
  return url && anonKey ? { url, anonKey, migrateLocal: true } : null;
}

export function saveCloudConfig(c: CloudConfig) {
  localStorage.setItem(KEY, JSON.stringify({ mode: 'cloud', ...c } satisfies Stored));
}

export function chooseLocalOnly() {
  localStorage.setItem(KEY, JSON.stringify({ mode: 'local' } satisfies Stored));
}

export function markMigrated() {
  const s = read();
  if (s?.mode === 'cloud') localStorage.setItem(KEY, JSON.stringify({ ...s, migrateLocal: false }));
}

/** Normaliza o endereço colado pelo usuário (aceita com ou sem https://, com barra no fim etc.). */
export function normalizeUrl(input: string): string {
  let u = input.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u;
}

/** Testa se o endereço e a chave funcionam e se as tabelas já foram criadas. */
export async function testConnection(url: string, anonKey: string): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    new URL(url);
  } catch {
    return { ok: false, message: 'Endereço inválido. Copie a "Project URL" do Supabase (ex.: https://abcd.supabase.co).' };
  }
  if (anonKey.trim().length < 20) return { ok: false, message: 'Chave inválida. Copie a chave "anon public" do Supabase.' };
  try {
    const sb = createClient(url, anonKey.trim(), { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await sb.from('categories').select('id').limit(1);
    if (!error) return { ok: true };
    const msg = `${error.code ?? ''} ${error.message}`;
    if (/42P01|PGRST205|does not exist|schema cache/i.test(msg)) {
      return { ok: false, message: 'Conectou, mas as tabelas ainda não existem. Rode o script do banco no SQL Editor do Supabase (passo 2).' };
    }
    if (/JWT|apikey|api key|401|Invalid/i.test(msg)) return { ok: false, message: 'A chave não foi aceita. Confira se copiou a chave "anon public" completa.' };
    return { ok: false, message: `O Supabase respondeu com erro: ${error.message}` };
  } catch (e) {
    return { ok: false, message: `Não foi possível conectar: ${(e as Error).message}. Confira o endereço e a internet.` };
  }
}

/** Link que conecta outro aparelho à mesma nuvem (a chave anon é pública por natureza). */
export function connectLink(cfg: { url: string; anonKey: string }): string {
  const base = location.href.split('#')[0];
  return `${base}#/conectar?u=${encodeURIComponent(cfg.url)}&k=${encodeURIComponent(cfg.anonKey)}`;
}

/** Se a página foi aberta por um link de conexão, salva a configuração e limpa o endereço. */
export function applyConnectLinkFromLocation(): boolean {
  const m = location.hash.match(/^#\/conectar\?(.*)$/);
  if (!m) return false;
  const p = new URLSearchParams(m[1]);
  const url = p.get('u');
  const anonKey = p.get('k');
  history.replaceState(null, '', location.href.split('#')[0] + '#/');
  if (!url || !anonKey) return false;
  saveCloudConfig({ url: normalizeUrl(url), anonKey, migrateLocal: false });
  return true;
}
