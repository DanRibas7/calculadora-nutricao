// Camada de persistência. Duas implementações com a mesma interface:
//  - LocalRepository: grava no armazenamento do navegador (localStorage). Funciona offline,
//    sem configuração, e os dados permanecem após fechar o aplicativo.
//  - SupabaseRepository: PostgreSQL na nuvem com login (dados acessíveis em vários aparelhos).
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { applyChange, type Change } from '../lib/ops';
import type { Database, Settings, TableName } from '../lib/types';
import { emptyDatabase } from '../data/seed';

export interface Repository {
  mode: 'local' | 'supabase';
  load(): Promise<Database | null>;
  commit(change: Change): Promise<void>;
  saveSettings(s: Settings): Promise<void>;
  replaceAll(db: Database): Promise<void>;
}

const TABLES: TableName[] = [
  'categories', 'ingredients', 'ingredientPriceHistory', 'resaleProducts', 'recipes', 'recipeItems', 'costHistory',
];

// ------------------------------------------------------------------ local

const KEY = 'padaria-precificacao:db:v1';

export class LocalRepository implements Repository {
  mode = 'local' as const;
  constructor(private storage: Storage = localStorage) {}

  /** Lê os dados deste aparelho (também usado para levar os dados à nuvem). */
  read(): Database | null {
    const raw = this.storage.getItem(KEY);
    if (!raw) return null;
    try {
      return { ...emptyDatabase(), ...JSON.parse(raw) } as Database;
    } catch {
      return null;
    }
  }

  private write(db: Database) {
    this.storage.setItem(KEY, JSON.stringify(db));
  }

  async load() {
    return this.read();
  }

  async commit(ch: Change) {
    this.write(applyChange(this.read() ?? emptyDatabase(), ch));
  }

  async saveSettings(s: Settings) {
    const db = this.read() ?? emptyDatabase();
    this.write({ ...db, settings: s });
  }

  async replaceAll(db: Database) {
    this.write(db);
  }
}

// ------------------------------------------------------------------ supabase

const SB_TABLE: Record<TableName, string> = {
  categories: 'categories',
  ingredients: 'ingredients',
  ingredientPriceHistory: 'ingredient_price_history',
  resaleProducts: 'resale_products',
  recipes: 'recipes',
  recipeItems: 'recipe_items',
  costHistory: 'cost_history',
};

const toSnake = (k: string) => k.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
const toCamel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const NUMERIC_FIELDS = new Set([
  'multiplier', 'packagePrice', 'unitsPerPackage', 'customMultiplier', 'packageCount', 'packageContent', 'purchasePrice',
  'oldPrice', 'newPrice', 'oldCostPerBase', 'newCostPerBase', 'quantity', 'yieldQty', 'oldUnitCost', 'newUnitCost',
  'oldSalePrice', 'newSalePrice',
]);

function rowOut(r: object) {
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [toSnake(k), v]));
}
function rowIn(r: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) {
    if (k === 'user_id') continue;
    const ck = toCamel(k);
    // Postgres numeric chega como string para manter precisão; convertemos aqui.
    out[ck] = NUMERIC_FIELDS.has(ck) && v != null ? Number(v) : v;
  }
  return out;
}

let client: SupabaseClient | null = null;
let clientUrl = '';
/** Cliente Supabase da configuração escolhida (a troca de configuração recarrega a página). */
export function getSupabase(cfg: { url: string; anonKey: string }): SupabaseClient {
  if (!client || clientUrl !== cfg.url) {
    client = createClient(cfg.url, cfg.anonKey);
    clientUrl = cfg.url;
  }
  return client;
}

export class SupabaseRepository implements Repository {
  mode = 'supabase' as const;
  constructor(private sb: SupabaseClient) {}

  async load(): Promise<Database | null> {
    const db = emptyDatabase();
    for (const t of TABLES) {
      const { data, error } = await this.sb.from(SB_TABLE[t]).select('*');
      if (error) throw new Error(`Erro ao carregar ${SB_TABLE[t]}: ${error.message}`);
      (db as unknown as Record<string, unknown[]>)[t] = (data ?? []).map(rowIn);
    }
    const { data: s } = await this.sb.from('settings').select('*').maybeSingle();
    if (s) db.settings = { adminPin: s.admin_pin ?? '' };
    if (!db.categories.length) return null;
    return db;
  }

  async commit(ch: Change) {
    // Ordem respeita as chaves estrangeiras: primeiro pais, depois filhos; exclusões ao contrário.
    for (const t of TABLES) {
      const rows = ch.upsert[t] as object[] | undefined;
      if (rows?.length) {
        const { error } = await this.sb.from(SB_TABLE[t]).upsert(rows.map(rowOut));
        if (error) throw new Error(`Erro ao salvar: ${error.message}`);
      }
    }
    for (const t of [...TABLES].reverse()) {
      const ids = ch.remove[t];
      if (ids?.length) {
        const { error } = await this.sb.from(SB_TABLE[t]).delete().in('id', ids);
        if (error) throw new Error(`Erro ao excluir: ${error.message}`);
      }
    }
  }

  async saveSettings(s: Settings) {
    // user_id é preenchido pelo banco (default auth.uid()); a linha é única por usuário.
    const { error } = await this.sb.from('settings').upsert({ admin_pin: s.adminPin }, { onConflict: 'user_id' });
    if (error) throw new Error(`Erro ao salvar configurações: ${error.message}`);
  }

  async replaceAll(db: Database) {
    const current = await this.load();
    if (current) {
      const remove: Change['remove'] = {};
      for (const t of TABLES) remove[t] = (current[t] as { id: string }[]).map((r) => r.id);
      await this.commit({ upsert: {}, remove });
    }
    const upsert: Change['upsert'] = {};
    for (const t of TABLES) (upsert as Record<string, unknown>)[t] = db[t];
    await this.commit({ upsert, remove: {} });
    await this.saveSettings(db.settings);
  }
}
