// Regras de negócio puras: cada operação recebe o banco atual e devolve um "Change"
// (linhas a gravar/excluir). Isso deixa a lógica testável e o mesmo Change é aplicado
// ao estado da tela e enviado ao banco persistente (local ou Supabase).
import {
  costPerBase, describePurchase, itemsOf, multiplierFor, recipeCost, resalePricing,
} from './calc';
import type {
  Category, CostHistory, Database, Ingredient, IngredientPriceHistory, Recipe, RecipeItem, ResaleProduct, TableName,
} from './types';

export type Rows = Partial<{ [K in TableName]: Database[K] }>;
export interface Change {
  upsert: Rows;
  remove: Partial<Record<TableName, string[]>>;
}

export const emptyChange = (): Change => ({ upsert: {}, remove: {} });

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function push<K extends TableName>(ch: Change, table: K, ...rows: Database[K]) {
  const list = (ch.upsert[table] ?? []) as Database[K];
  (list as unknown[]).push(...(rows as unknown[]));
  (ch.upsert as Record<string, unknown>)[table] = list;
}

function del(ch: Change, table: TableName, ...ids: string[]) {
  ch.remove[table] = [...(ch.remove[table] ?? []), ...ids];
}

/** Aplica um Change ao banco em memória (imutável). */
export function applyChange(db: Database, ch: Change): Database {
  const next: Database = { ...db };
  for (const t of Object.keys(ch.remove) as TableName[]) {
    const ids = new Set(ch.remove[t]);
    (next as unknown as Record<string, { id: string }[]>)[t] = (next[t] as { id: string }[]).filter((r) => !ids.has(r.id));
  }
  for (const t of Object.keys(ch.upsert) as TableName[]) {
    const rows = ch.upsert[t] as { id: string }[];
    const map = new Map((next[t] as { id: string }[]).map((r) => [r.id, r]));
    for (const r of rows) map.set(r.id, r);
    (next as unknown as Record<string, { id: string }[]>)[t] = [...map.values()];
  }
  return next;
}

// ------------------------------------------------------------------ snapshots de preço

interface Snap { unitCost: number; salePrice: number }

function recipeSnap(db: Database, r: Recipe, items?: RecipeItem[]): Snap | null {
  const rc = recipeCost(db, r, items ?? itemsOf(db, r.id));
  if (!rc.pricing) return null;
  return { unitCost: rc.pricing.unitCost, salePrice: rc.pricing.salePrice };
}

function resaleSnap(db: Database, p: ResaleProduct): Snap | null {
  const pr = resalePricing(db, p);
  return pr ? { unitCost: pr.unitCost, salePrice: pr.salePrice } : null;
}

const EPS = 1e-9;
function changed(a: Snap | null, b: Snap | null) {
  if (!a || !b) return false;
  return Math.abs(a.unitCost - b.unitCost) > EPS || Math.abs(a.salePrice - b.salePrice) > EPS;
}

function costEntry(kind: 'revenda' | 'receita', id: string, name: string, a: Snap, b: Snap, reason: string, now: string): CostHistory {
  return {
    id: uid(), productKind: kind, productId: id, productName: name, date: now,
    oldUnitCost: a.unitCost, newUnitCost: b.unitCost, oldSalePrice: a.salePrice, newSalePrice: b.salePrice, reason,
  };
}

// ------------------------------------------------------------------ ingredientes

/**
 * Salva um ingrediente. Se o valor de compra mudar:
 *  1) grava o histórico de preço do ingrediente;
 *  2) recalcula TODAS as receitas que usam o ingrediente (custos sempre vêm da referência)
 *     e registra a variação de custo/preço de cada uma no histórico.
 */
export function saveIngredient(db: Database, input: Ingredient, now = new Date().toISOString()): Change {
  const ch = emptyChange();
  const prev = db.ingredients.find((i) => i.id === input.id);
  const ing: Ingredient = { ...input, createdAt: prev?.createdAt ?? now, updatedAt: now };
  push(ch, 'ingredients', ing);

  const oldCpb = prev ? costPerBase(prev) : null;
  const newCpb = costPerBase(ing);
  if (!newCpb) throw new Error('Informe valor pago e quantidade comprada maiores que zero.');
  const priceChanged = !prev || prev.purchasePrice !== ing.purchasePrice || !oldCpb || !oldCpb.eq(newCpb);
  if (priceChanged) {
    const h: IngredientPriceHistory = {
      id: uid(), ingredientId: ing.id, date: now,
      oldPrice: prev ? prev.purchasePrice : null, newPrice: ing.purchasePrice,
      oldCostPerBase: oldCpb ? oldCpb.toNumber() : null, newCostPerBase: newCpb.toNumber(),
      purchaseDesc: describePurchase(ing),
    };
    push(ch, 'ingredientPriceHistory', h);
  }

  if (prev && oldCpb && !oldCpb.eq(newCpb)) {
    const after = applyChange(db, ch);
    const affected = new Set(db.recipeItems.filter((it) => it.ingredientId === ing.id).map((it) => it.recipeId));
    for (const r of db.recipes.filter((r) => affected.has(r.id))) {
      const a = recipeSnap(db, r);
      const b = recipeSnap(after, r);
      if (a && b && changed(a, b)) {
        push(ch, 'costHistory', costEntry('receita', r.id, r.name, a, b, `Preço de ${ing.name} alterado`, now));
      }
    }
  }
  return ch;
}

export function recipesUsingIngredient(db: Database, ingredientId: string): Recipe[] {
  const ids = new Set(db.recipeItems.filter((i) => i.ingredientId === ingredientId).map((i) => i.recipeId));
  return db.recipes.filter((r) => ids.has(r.id));
}

export function deleteIngredient(db: Database, id: string): Change {
  const used = recipesUsingIngredient(db, id);
  if (used.length) {
    throw new Error(`Este ingrediente é usado em: ${used.map((r) => r.name).join(', ')}. Remova-o dessas receitas antes de excluir.`);
  }
  const ch = emptyChange();
  del(ch, 'ingredients', id);
  del(ch, 'ingredientPriceHistory', ...db.ingredientPriceHistory.filter((h) => h.ingredientId === id).map((h) => h.id));
  return ch;
}

// ------------------------------------------------------------------ revenda

export function saveResale(db: Database, input: ResaleProduct, now = new Date().toISOString()): Change {
  const ch = emptyChange();
  const prev = db.resaleProducts.find((p) => p.id === input.id);
  const p: ResaleProduct = { ...input, createdAt: prev?.createdAt ?? now, updatedAt: now };
  if (!resalePricing(db, p)) throw new Error('Informe valor pago e quantidade de unidades maiores que zero.');
  push(ch, 'resaleProducts', p);
  if (prev) {
    const a = resaleSnap(db, prev);
    const b = resaleSnap(db, p);
    if (a && b && changed(a, b)) push(ch, 'costHistory', costEntry('revenda', p.id, p.name, a, b, 'Valor de compra ou multiplicador alterado', now));
  }
  return ch;
}

export function deleteResale(_db: Database, id: string): Change {
  const ch = emptyChange();
  del(ch, 'resaleProducts', id);
  return ch;
}

// ------------------------------------------------------------------ receitas

export function saveRecipe(db: Database, input: Recipe, items: Omit<RecipeItem, 'recipeId' | 'position'>[], now = new Date().toISOString()): Change {
  const ch = emptyChange();
  if (!input.name.trim()) throw new Error('Informe o nome do produto.');
  if (!(input.yieldQty > 0)) throw new Error('Informe quanto a receita produz (maior que zero).');
  if (!items.length) throw new Error('Adicione pelo menos um ingrediente.');
  for (const it of items) {
    if (!db.ingredients.some((i) => i.id === it.ingredientId)) throw new Error('Selecione o ingrediente em todas as linhas.');
    if (!(it.quantity > 0)) throw new Error('Informe quantidades maiores que zero para todos os ingredientes.');
  }
  const prev = db.recipes.find((r) => r.id === input.id);
  const recipe: Recipe = { ...input, createdAt: prev?.createdAt ?? now, updatedAt: now };
  const newItems: RecipeItem[] = items.map((it, i) => ({ ...it, id: it.id || uid(), recipeId: recipe.id, position: i }));
  const rc = recipeCost(db, recipe, newItems);
  if (rc.hasErrors) {
    const err = rc.items.find((r) => r.error);
    throw new Error(err?.error ?? 'Verifique os ingredientes da receita.');
  }
  push(ch, 'recipes', recipe);
  push(ch, 'recipeItems', ...newItems);
  const keep = new Set(newItems.map((i) => i.id));
  const stale = itemsOf(db, recipe.id).filter((i) => !keep.has(i.id)).map((i) => i.id);
  if (stale.length) del(ch, 'recipeItems', ...stale);
  if (prev) {
    const a = recipeSnap(db, prev);
    const b = recipeSnap(db, recipe, newItems);
    if (a && b && changed(a, b)) push(ch, 'costHistory', costEntry('receita', recipe.id, recipe.name, a, b, 'Receita editada', now));
  }
  return ch;
}

export function deleteRecipe(db: Database, id: string): Change {
  const ch = emptyChange();
  del(ch, 'recipes', id);
  del(ch, 'recipeItems', ...itemsOf(db, id).map((i) => i.id));
  return ch;
}

export function duplicateRecipe(db: Database, id: string, now = new Date().toISOString()): { change: Change; newId: string } {
  const r = db.recipes.find((x) => x.id === id);
  if (!r) throw new Error('Receita não encontrada.');
  const newId = uid();
  const copy: Recipe = { ...r, id: newId, name: `${r.name} (cópia)`, createdAt: now, updatedAt: now };
  const ch = emptyChange();
  push(ch, 'recipes', copy);
  push(ch, 'recipeItems', ...itemsOf(db, id).map((it) => ({ ...it, id: uid(), recipeId: newId })));
  return { change: ch, newId };
}

// ------------------------------------------------------------------ categorias / multiplicadores

export function saveCategory(db: Database, input: Category, now = new Date().toISOString()): Change {
  if (!input.name.trim()) throw new Error('Informe o nome da categoria.');
  if (!(input.multiplier > 0)) throw new Error('O multiplicador deve ser maior que zero.');
  const ch = emptyChange();
  const prev = db.categories.find((c) => c.id === input.id);
  const cat: Category = { ...input, updatedAt: now };
  push(ch, 'categories', cat);
  if (prev && prev.multiplier !== cat.multiplier) {
    const after = applyChange(db, ch);
    const reason = `Multiplicador de ${cat.name} alterado`;
    for (const p of db.resaleProducts.filter((p) => p.categoryId === cat.id && p.customMultiplier == null)) {
      const a = resaleSnap(db, p), b = resaleSnap(after, p);
      if (a && b && changed(a, b)) push(ch, 'costHistory', costEntry('revenda', p.id, p.name, a, b, reason, now));
    }
    for (const r of db.recipes.filter((r) => r.categoryId === cat.id && r.customMultiplier == null)) {
      const a = recipeSnap(db, r), b = recipeSnap(after, r);
      if (a && b && changed(a, b)) push(ch, 'costHistory', costEntry('receita', r.id, r.name, a, b, reason, now));
    }
  }
  return ch;
}

export function deleteCategory(db: Database, id: string): Change {
  const n = db.resaleProducts.filter((p) => p.categoryId === id).length + db.recipes.filter((r) => r.categoryId === id).length;
  if (n) throw new Error(`Esta categoria está em uso por ${n} produto(s). Mude a categoria deles antes de excluir.`);
  const ch = emptyChange();
  del(ch, 'categories', id);
  return ch;
}

export { multiplierFor };
