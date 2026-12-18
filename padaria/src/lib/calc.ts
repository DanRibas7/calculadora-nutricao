// Motor de cálculo. Usa decimal.js (precisão de 40 dígitos) e só arredonda na exibição.
import Decimal from 'decimal.js';
import type { Category, Database, Dimension, Ingredient, Recipe, RecipeItem, ResaleProduct, Unit } from './types';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export const D = (v: number | string | Decimal) => new Decimal(v);

// ---------------------------------------------------------------- unidades

export const UNITS: Record<Unit, { label: string; dimension: Dimension; toBase: number; base: 'g' | 'ml' | 'un' }> = {
  kg: { label: 'kg (quilo)', dimension: 'massa', toBase: 1000, base: 'g' },
  g: { label: 'g (grama)', dimension: 'massa', toBase: 1, base: 'g' },
  mg: { label: 'mg (miligrama)', dimension: 'massa', toBase: 0.001, base: 'g' },
  L: { label: 'L (litro)', dimension: 'volume', toBase: 1000, base: 'ml' },
  ml: { label: 'ml (mililitro)', dimension: 'volume', toBase: 1, base: 'ml' },
  un: { label: 'unidade', dimension: 'contagem', toBase: 1, base: 'un' },
  dz: { label: 'dúzia', dimension: 'contagem', toBase: 12, base: 'un' },
};

export const BASE_LABEL: Record<'g' | 'ml' | 'un', string> = { g: 'grama', ml: 'ml', un: 'unidade' };

export function isValidPositive(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

/** Converte uma quantidade para a unidade-base da sua dimensão (kg→g, L→ml, dz→un). */
export function toBaseQty(qty: number, unit: Unit): Decimal {
  return D(qty).times(UNITS[unit].toBase);
}

export function baseUnitOf(ing: Pick<Ingredient, 'purchaseUnit'>): 'g' | 'ml' | 'un' {
  return UNITS[ing.purchaseUnit].base;
}

/** Quantidade total comprada, na unidade-base. */
export function totalBaseQty(ing: Pick<Ingredient, 'packageCount' | 'packageContent' | 'purchaseUnit'>): Decimal {
  return D(ing.packageCount || 0).times(ing.packageContent || 0).times(UNITS[ing.purchaseUnit].toBase);
}

/** Custo por unidade-base (R$/g, R$/ml ou R$/un). Retorna null se a compra for inválida (evita divisão por zero). */
export function costPerBase(ing: Pick<Ingredient, 'packageCount' | 'packageContent' | 'purchaseUnit' | 'purchasePrice'>): Decimal | null {
  const total = totalBaseQty(ing);
  if (total.lte(0) || !(ing.purchasePrice >= 0)) return null;
  return D(ing.purchasePrice).div(total);
}

/** Unidades que podem ser usadas numa receita para este ingrediente. */
export function allowedUnitsFor(ing: Ingredient): Unit[] {
  const dims = new Set<Dimension>([UNITS[ing.purchaseUnit].dimension]);
  if (ing.equivalence) dims.add(UNITS[ing.equivalence.altUnit].dimension);
  return (Object.keys(UNITS) as Unit[]).filter((u) => dims.has(UNITS[u].dimension));
}

/**
 * Converte a quantidade usada na receita para a unidade-base do ingrediente.
 * Só converte entre dimensões diferentes (ex.: g → un) se o ingrediente tiver equivalência informada.
 */
export function usageInIngredientBase(ing: Ingredient, qty: number, unit: Unit): Decimal | null {
  const ingDim = UNITS[ing.purchaseUnit].dimension;
  const useDim = UNITS[unit].dimension;
  const base = toBaseQty(qty, unit);
  if (ingDim === useDim) return base;
  const eq = ing.equivalence;
  if (!eq || UNITS[eq.altUnit].dimension !== useDim || !(eq.altQty > 0) || !(eq.baseQty > 0)) return null;
  // eq: baseQty (unidade-base do ingrediente) = altQty (altUnit)
  return base.times(eq.baseQty).div(eq.altQty);
}

// ---------------------------------------------------------------- precificação

export function multiplierFor(categories: Category[], categoryId: string, custom: number | null): number {
  if (custom != null && custom > 0) return custom;
  return categories.find((c) => c.id === categoryId)?.multiplier ?? 1;
}

export interface PriceBreakdown {
  unitCost: number;
  multiplier: number;
  salePrice: number;
  /** Diferença preço − custo */
  margin: number;
  /** Acréscimo sobre o custo em % (multiplicador − 1) × 100 */
  markupPct: number;
}

/** PREÇO DE VENDA = CUSTO UNITÁRIO × MULTIPLICADOR */
export function priceFrom(unitCost: Decimal | number, multiplier: number): PriceBreakdown {
  const c = D(unitCost);
  const sale = c.times(multiplier);
  return {
    unitCost: c.toNumber(),
    multiplier,
    salePrice: sale.toNumber(),
    margin: sale.minus(c).toNumber(),
    markupPct: D(multiplier).minus(1).times(100).toNumber(),
  };
}

export function resaleUnitCost(p: Pick<ResaleProduct, 'packagePrice' | 'unitsPerPackage'>): Decimal | null {
  if (!isValidPositive(p.unitsPerPackage) || !(p.packagePrice >= 0)) return null;
  return D(p.packagePrice).div(p.unitsPerPackage);
}

export function resalePricing(db: Pick<Database, 'categories'>, p: ResaleProduct): PriceBreakdown | null {
  const c = resaleUnitCost(p);
  if (!c) return null;
  return priceFrom(c, multiplierFor(db.categories, p.categoryId, p.customMultiplier));
}

export interface ItemCost {
  item: RecipeItem;
  ingredient: Ingredient | undefined;
  baseQty: number | null;
  costPerBase: number | null;
  cost: number | null;
  error: string | null;
}

export interface RecipeCost {
  items: ItemCost[];
  totalCost: number;
  unitCost: number | null;
  pricing: PriceBreakdown | null;
  hasErrors: boolean;
}

/** Calcula o custo da receita SEMPRE consultando o preço atual de cada ingrediente no banco. */
export function recipeCost(db: Pick<Database, 'categories' | 'ingredients'>, recipe: Recipe, items: RecipeItem[]): RecipeCost {
  let total = D(0);
  let hasErrors = false;
  const rows: ItemCost[] = items
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((item) => {
      const ingredient = db.ingredients.find((i) => i.id === item.ingredientId);
      if (!ingredient) {
        hasErrors = true;
        return { item, ingredient, baseQty: null, costPerBase: null, cost: null, error: 'Ingrediente não encontrado' };
      }
      if (!isValidPositive(item.quantity)) {
        hasErrors = true;
        return { item, ingredient, baseQty: null, costPerBase: null, cost: null, error: 'Quantidade inválida' };
      }
      const cpb = costPerBase(ingredient);
      const bq = usageInIngredientBase(ingredient, item.quantity, item.unit);
      if (!cpb) {
        hasErrors = true;
        return { item, ingredient, baseQty: bq?.toNumber() ?? null, costPerBase: null, cost: null, error: 'Compra do ingrediente inválida' };
      }
      if (!bq) {
        hasErrors = true;
        return {
          item, ingredient, baseQty: null, costPerBase: cpb.toNumber(), cost: null,
          error: `Unidade incompatível: informe uma equivalência no cadastro de ${ingredient.name}`,
        };
      }
      const cost = bq.times(cpb);
      total = total.plus(cost);
      return { item, ingredient, baseQty: bq.toNumber(), costPerBase: cpb.toNumber(), cost: cost.toNumber(), error: null };
    });
  const unit = isValidPositive(recipe.yieldQty) ? total.div(recipe.yieldQty) : null;
  return {
    items: rows,
    totalCost: total.toNumber(),
    unitCost: unit?.toNumber() ?? null,
    pricing: unit ? priceFrom(unit, multiplierFor(db.categories, recipe.categoryId, recipe.customMultiplier)) : null,
    hasErrors,
  };
}

export function itemsOf(db: Pick<Database, 'recipeItems'>, recipeId: string): RecipeItem[] {
  return db.recipeItems.filter((i) => i.recipeId === recipeId);
}

// ---------------------------------------------------------------- formatação pt-BR

/** Arredonda meio para cima (11,655 → 11,66), sem os desvios de ponto flutuante. */
export function round(v: number, places = 2): number {
  return D(v).toDecimalPlaces(places, Decimal.ROUND_HALF_UP).toNumber();
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fmtBRL(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return brl.format(round(v, 2));
}

/** Para custos pequenos (por grama/ml): mostra até 6 casas significativas sem arredondar à 2ª casa. */
export function fmtBRLPrecise(v: number | null | undefined, maxDigits = 5): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: maxDigits,
  }).format(round(v, maxDigits));
}

export function fmtNum(v: number | null | undefined, maxDigits = 3, minDigits = 0): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: minDigits, maximumFractionDigits: maxDigits }).format(round(v, maxDigits));
}

export function fmtMult(v: number): string {
  return fmtNum(v, 2, 2);
}

export function fmtPct(v: number): string {
  return `${fmtNum(v, 1)}%`;
}

export function fmtDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return withTime
    ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
    : d.toLocaleDateString('pt-BR');
}

/** Lê número digitado no padrão brasileiro ("1.234,56" ou "0,5") ou com ponto ("0.5"). */
export function parseBR(input: string): number | null {
  const s = input.trim().replace(/\s|R\$/g, '');
  if (!s) return null;
  let norm: string;
  if (s.includes(',')) norm = s.replace(/\./g, '').replace(',', '.');
  else norm = s;
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(norm)) return null;
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

/** Converte número para texto editável pt-BR, sem separador de milhar. */
export function toInput(v: number | null | undefined, maxDigits = 6): string {
  if (v == null || !Number.isFinite(v)) return '';
  return D(v).toDecimalPlaces(maxDigits).toString().replace('.', ',');
}

export function describePurchase(ing: Pick<Ingredient, 'packageCount' | 'packageContent' | 'purchaseUnit' | 'packageType'>): string {
  const pkg = ing.packageType ? ` (${ing.packageType})` : '';
  const content = `${fmtNum(ing.packageContent)} ${ing.purchaseUnit}`;
  return ing.packageCount === 1 ? `${content}${pkg}` : `${fmtNum(ing.packageCount)} × ${content}${pkg}`;
}

/** Texto explicativo do multiplicador, em linguagem simples. */
export function multiplierExplanation(mult: number, costLabel = 'custo'): string {
  const pct = fmtPct(D(mult).minus(1).times(100).toNumber());
  const named: Record<string, string> = { '2': 'ao dobro', '3': 'ao triplo', '4': 'ao quádruplo', '1': 'ao mesmo valor' };
  const key = D(mult).toString();
  const what = named[key] ? named[key] : `a ${fmtMult(mult)} vezes o valor`;
  return `Isso significa que o preço de venda corresponde ${what} do ${costLabel}, representando um acréscimo de ${pct} sobre o custo.`;
}
