// Visões calculadas a partir do banco (sempre com os preços atuais dos ingredientes).
import { costPerBase, itemsOf, multiplierFor, recipeCost, resalePricing, resaleUnitCost } from './calc';
import type { Database, ProductKind } from './types';

export interface ProductRow {
  id: string;
  kind: ProductKind;
  name: string;
  categoryId: string;
  categoryName: string;
  unitCost: number | null;
  multiplier: number;
  salePrice: number | null;
  detail: string;
}

export function allProducts(db: Database): ProductRow[] {
  const catName = (id: string) => db.categories.find((c) => c.id === id)?.name ?? '—';
  const rows: ProductRow[] = [];
  for (const p of db.resaleProducts) {
    const pr = resalePricing(db, p);
    rows.push({
      id: p.id, kind: 'revenda', name: p.name, categoryId: p.categoryId, categoryName: catName(p.categoryId),
      unitCost: resaleUnitCost(p)?.toNumber() ?? null, multiplier: multiplierFor(db.categories, p.categoryId, p.customMultiplier),
      salePrice: pr?.salePrice ?? null, detail: p.supplier,
    });
  }
  for (const r of db.recipes) {
    const rc = recipeCost(db, r, itemsOf(db, r.id));
    rows.push({
      id: r.id, kind: 'receita', name: r.name, categoryId: r.categoryId, categoryName: catName(r.categoryId),
      unitCost: rc.unitCost, multiplier: multiplierFor(db.categories, r.categoryId, r.customMultiplier),
      salePrice: rc.pricing?.salePrice ?? null, detail: `Rende ${r.yieldQty} ${r.yieldUnit}`,
    });
  }
  return rows;
}

const DAY = 86400000;

/** Última alteração de preço de cada ingrediente (exclui o cadastro inicial). */
export function recentIngredientChanges(db: Database, days = 30) {
  const since = Date.now() - days * DAY;
  const latest = new Map<string, (typeof db.ingredientPriceHistory)[number]>();
  for (const h of db.ingredientPriceHistory) {
    if (h.oldCostPerBase == null || new Date(h.date).getTime() < since) continue;
    const cur = latest.get(h.ingredientId);
    if (!cur || cur.date < h.date) latest.set(h.ingredientId, h);
  }
  return [...latest.values()]
    .map((h) => ({ h, ingredient: db.ingredients.find((i) => i.id === h.ingredientId) }))
    .filter((x) => x.ingredient)
    .sort((a, b) => b.h.date.localeCompare(a.h.date));
}

/** Alertas: ingredientes cuja última alteração foi um AUMENTO de custo. */
export function priceIncreaseAlerts(db: Database, days = 30) {
  return recentIngredientChanges(db, days)
    .filter(({ h }) => h.oldCostPerBase != null && h.newCostPerBase > h.oldCostPerBase)
    .map(({ h, ingredient }) => ({
      h, ingredient: ingredient!,
      pct: ((h.newCostPerBase - h.oldCostPerBase!) / h.oldCostPerBase!) * 100,
      affected: new Set(db.recipeItems.filter((i) => i.ingredientId === h.ingredientId).map((i) => i.recipeId)).size,
      current: costPerBase(ingredient!)?.toNumber() ?? 0,
    }));
}

/** Produtos cujo custo aumentou nos últimos N dias (compara o primeiro e o último registro do período). */
export function productsWithCostIncrease(db: Database, days = 30) {
  const since = Date.now() - days * DAY;
  const byProduct = new Map<string, typeof db.costHistory>();
  for (const c of db.costHistory) {
    if (new Date(c.date).getTime() < since) continue;
    byProduct.set(c.productId, [...(byProduct.get(c.productId) ?? []), c]);
  }
  const out: { productId: string; kind: ProductKind; name: string; from: number; to: number; pct: number; date: string }[] = [];
  for (const [productId, list] of byProduct) {
    const exists = db.recipes.some((r) => r.id === productId) || db.resaleProducts.some((p) => p.id === productId);
    if (!exists) continue;
    list.sort((a, b) => a.date.localeCompare(b.date));
    const first = list[0], last = list[list.length - 1];
    if (last.newUnitCost > first.oldUnitCost + 1e-9) {
      out.push({
        productId, kind: last.productKind, name: last.productName, from: first.oldUnitCost, to: last.newUnitCost,
        pct: ((last.newUnitCost - first.oldUnitCost) / first.oldUnitCost) * 100, date: last.date,
      });
    }
  }
  return out.sort((a, b) => b.pct - a.pct);
}

export function totalRecipesCost(db: Database) {
  return db.recipes.reduce((s, r) => s + recipeCost(db, r, itemsOf(db, r.id)).totalCost, 0);
}
