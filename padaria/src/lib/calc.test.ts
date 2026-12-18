import { describe, expect, it } from 'vitest';
import {
  costPerBase, fmtBRL, multiplierExplanation, parseBR, priceFrom, recipeCost, resalePricing, round, toBaseQty, usageInIngredientBase,
} from './calc';
import {
  applyChange, deleteCategory, deleteIngredient, duplicateRecipe, saveCategory, saveIngredient, saveRecipe, saveResale, uid,
} from './ops';
import { allProducts, priceIncreaseAlerts, productsWithCostIncrease } from './derived';
import { buildSeed, categoriesOnly } from '../data/seed';
import { toCSV } from '../pages/PriceList';
import type { Database, Ingredient, Recipe, ResaleProduct, Unit } from './types';
import { LocalRepository } from '../store/repository';

const nbsp = (s: string) => s.replace(/\u00a0/g, ' ');

function ingredient(name: string, price: number, content: number, unit: Unit, extra: Partial<Ingredient> = {}): Ingredient {
  return {
    id: uid(), name, category: '', supplier: '', packageType: 'pacote', packageCount: 1, packageContent: content,
    purchaseUnit: unit, purchasePrice: price, equivalence: null, notes: '', createdAt: '', updatedAt: '', ...extra,
  };
}

describe('conversões de unidades', () => {
  it('converte kg→g, L→ml, dz→un', () => {
    expect(toBaseQty(25, 'kg').toNumber()).toBe(25000);
    expect(toBaseQty(1.5, 'L').toNumber()).toBe(1500);
    expect(toBaseQty(2, 'dz').toNumber()).toBe(24);
    expect(toBaseQty(500, 'mg').toNumber()).toBe(0.5);
  });

  it('farinha R$ 89 / 25 kg = R$ 0,00356 por grama (sem arredondar)', () => {
    const f = ingredient('Farinha', 89, 25, 'kg');
    expect(costPerBase(f)!.toNumber()).toBe(0.00356);
    // 100 g = R$ 0,356 → exibido R$ 0,36
    expect(costPerBase(f)!.times(100).toNumber()).toBe(0.356);
    expect(nbsp(fmtBRL(0.356))).toBe('R$ 0,36');
  });

  it('chocolate R$ 40 / 2 kg = R$ 0,02/g; leite R$ 6 / 1 L = R$ 0,006/ml', () => {
    expect(costPerBase(ingredient('Choc', 40, 2, 'kg'))!.toNumber()).toBe(0.02);
    expect(costPerBase(ingredient('Leite', 6, 1, 'L'))!.toNumber()).toBe(0.006);
  });

  it('várias embalagens: 3 caixas de 12 un por R$ 36 = R$ 1/un', () => {
    expect(costPerBase(ingredient('X', 36, 12, 'un', { packageCount: 3 }))!.toNumber()).toBe(1);
  });

  it('impede divisão por zero', () => {
    expect(costPerBase(ingredient('X', 10, 0, 'kg'))).toBeNull();
    expect(costPerBase(ingredient('X', 10, 5, 'kg', { packageCount: 0 }))).toBeNull();
  });

  it('não converte massa↔volume sem equivalência; converte com equivalência informada', () => {
    const leite = ingredient('Leite', 6, 1, 'L');
    expect(usageInIngredientBase(leite, 100, 'g')).toBeNull();
    const ovo = ingredient('Ovo', 24, 30, 'un', { equivalence: { baseQty: 1, altUnit: 'g', altQty: 50 } });
    expect(usageInIngredientBase(ovo, 150, 'g')!.toNumber()).toBe(3);
    expect(usageInIngredientBase(ovo, 1, 'kg')!.toNumber()).toBe(20);
  });

  it('lê números no padrão brasileiro', () => {
    expect(parseBR('1.234,56')).toBe(1234.56);
    expect(parseBR('0,5')).toBe(0.5);
    expect(parseBR('0.5')).toBe(0.5);
    expect(parseBR('R$ 89,00')).toBe(89);
    expect(parseBR('abc')).toBeNull();
    expect(parseBR('')).toBeNull();
  });
});

describe('precificação de revenda', () => {
  it('Refrigerante: R$ 3,00 × 2,00 = R$ 6,00, acréscimo 100%', () => {
    const p = priceFrom(3, 2);
    expect(p.salePrice).toBe(6);
    expect(p.margin).toBe(3);
    expect(p.markupPct).toBe(100);
    expect(multiplierExplanation(2, 'custo de aquisição')).toContain('corresponde ao dobro do custo de aquisição');
    expect(multiplierExplanation(2)).toContain('acréscimo de 100%');
    expect(multiplierExplanation(3.33, 'custo de produção')).toContain('corresponde a 3,33 vezes o valor do custo de produção, representando um acréscimo de 233%');
  });

  it('fardo de 12 latas por R$ 36 → custo R$ 3 → venda R$ 6', () => {
    const db = categoriesOnly();
    const cat = db.categories.find((c) => c.name === 'Bebidas de 350 ml')!;
    const p: ResaleProduct = {
      id: uid(), name: 'Refri', categoryId: cat.id, supplier: '', packagePrice: 36, unitsPerPackage: 12,
      customMultiplier: null, notes: '', createdAt: '', updatedAt: '',
    };
    expect(resalePricing(db, p)!.salePrice).toBe(6);
    expect(resalePricing(db, { ...p, customMultiplier: 2.5 })!.salePrice).toBe(7.5);
  });

  it('todos os multiplicadores padrão', () => {
    const m = Object.fromEntries(categoriesOnly().categories.map((c) => [c.name, c.multiplier]));
    expect(m).toEqual({
      'Bebidas de 350 ml': 2, 'Bebidas de 600 ml ou mais': 1.66, 'Cesta básica': 1.42, Mercearia: 1.66,
      'Balas e chocolates': 2, 'Produção própria': 2, 'Produtos para revenda': 2, Padaria: 3.33,
      'Confeitaria / festas': 3, 'Pão francês': 4,
    });
  });

  it('arredonda meio para cima: R$ 3,50 × 3,33 = R$ 11,66', () => {
    const p = priceFrom(3.5, 3.33);
    expect(p.salePrice).toBe(11.655);
    expect(round(p.salePrice)).toBe(11.66);
    expect(nbsp(fmtBRL(p.salePrice))).toBe('R$ 11,66');
  });

  it('valida entradas', () => {
    const db = categoriesOnly();
    const base: ResaleProduct = {
      id: uid(), name: 'X', categoryId: db.categories[0].id, supplier: '', packagePrice: 10, unitsPerPackage: 0,
      customMultiplier: null, notes: '', createdAt: '', updatedAt: '',
    };
    expect(() => saveResale(db, base)).toThrow();
  });
});

function bakery() {
  let db: Database = categoriesOnly('2026-01-01T00:00:00.000Z');
  const padaria = db.categories.find((c) => c.name === 'Padaria')!;
  const farinha = ingredient('Farinha de trigo', 89, 25, 'kg');
  const acucar = ingredient('Açúcar', 20, 5, 'kg');
  const leite = ingredient('Leite', 6, 1, 'L');
  const ovos = ingredient('Ovos', 24, 30, 'un');
  for (const i of [farinha, acucar, leite, ovos]) db = applyChange(db, saveIngredient(db, i, '2026-01-01T00:00:00.000Z'));
  const mk = (name: string, yieldQty: number): Recipe => ({
    id: uid(), name, categoryId: padaria.id, customMultiplier: null, yieldQty, yieldUnit: 'unidades', notes: '', createdAt: '', updatedAt: '',
  });
  const recipes: Recipe[] = [];
  for (let k = 1; k <= 5; k++) {
    const r = mk(`Receita ${k}`, 10);
    db = applyChange(db, saveRecipe(db, r, [
      { id: '', ingredientId: farinha.id, quantity: 100 * k, unit: 'g' },
      { id: '', ingredientId: leite.id, quantity: 250, unit: 'ml' },
    ], '2026-01-02T00:00:00.000Z'));
    recipes.push(r);
  }
  const semFarinha = mk('Sem farinha', 4);
  db = applyChange(db, saveRecipe(db, semFarinha, [{ id: '', ingredientId: ovos.id, quantity: 4, unit: 'un' }], '2026-01-02T00:00:00.000Z'));
  return { db, farinha, acucar, leite, ovos, recipes, semFarinha, padaria };
}

describe('receitas', () => {
  it('bolo de chocolate: custo por ingrediente, total, unitário e preço', () => {
    let { db, farinha, acucar, leite, ovos, padaria } = bakery();
    const choc = ingredient('Chocolate em gotas', 40, 2, 'kg');
    const fermento = ingredient('Fermento', 6, 100, 'g');
    db = applyChange(db, saveIngredient(db, choc));
    db = applyChange(db, saveIngredient(db, fermento));
    const bolo: Recipe = { id: uid(), name: 'Bolo', categoryId: padaria.id, customMultiplier: null, yieldQty: 10, yieldUnit: 'unidades', notes: '', createdAt: '', updatedAt: '' };
    db = applyChange(db, saveRecipe(db, bolo, [
      { id: '', ingredientId: farinha.id, quantity: 500, unit: 'g' },
      { id: '', ingredientId: acucar.id, quantity: 300, unit: 'g' },
      { id: '', ingredientId: choc.id, quantity: 200, unit: 'g' },
      { id: '', ingredientId: leite.id, quantity: 250, unit: 'ml' },
      { id: '', ingredientId: ovos.id, quantity: 4, unit: 'un' },
      { id: '', ingredientId: fermento.id, quantity: 15, unit: 'g' },
    ]));
    const rc = recipeCost(db, bolo, db.recipeItems.filter((i) => i.recipeId === bolo.id));
    const costs = rc.items.map((i) => i.cost);
    // farinha 500 × 0,00356 = 1,78 ; açúcar 300 × 0,004 = 1,20 ; choc 200 × 0,02 = 4 ; leite 250 × 0,006 = 1,5 ; ovos 4 × 0,8 = 3,2 ; fermento 15 × 0,06 = 0,9
    expect(costs).toEqual([1.78, 1.2, 4, 1.5, 3.2, 0.9]);
    expect(rc.totalCost).toBe(12.58);
    expect(rc.unitCost).toBe(1.258);
    expect(rc.pricing!.multiplier).toBe(3.33);
    expect(rc.pricing!.salePrice).toBeCloseTo(4.18914, 10);
    expect(nbsp(fmtBRL(rc.pricing!.salePrice))).toBe('R$ 4,19');
  });

  it('exemplo do enunciado: custo R$ 35 / 10 = R$ 3,50 → R$ 11,66', () => {
    const p = priceFrom(35 / 10, 3.33);
    expect(nbsp(fmtBRL(p.unitCost))).toBe('R$ 3,50');
    expect(nbsp(fmtBRL(p.salePrice))).toBe('R$ 11,66');
  });

  it('a receita guarda a referência do ingrediente, não o preço', () => {
    const { db } = bakery();
    const item = db.recipeItems[0] as unknown as Record<string, unknown>;
    expect(Object.keys(item).sort()).toEqual(['id', 'ingredientId', 'position', 'quantity', 'recipeId', 'unit']);
  });

  it('rejeita unidade incompatível sem equivalência e quantidade zero', () => {
    const { db, leite, padaria } = bakery();
    const r: Recipe = { id: uid(), name: 'X', categoryId: padaria.id, customMultiplier: null, yieldQty: 1, yieldUnit: 'un', notes: '', createdAt: '', updatedAt: '' };
    expect(() => saveRecipe(db, r, [{ id: '', ingredientId: leite.id, quantity: 100, unit: 'g' }])).toThrow(/equivalência/);
    expect(() => saveRecipe(db, r, [{ id: '', ingredientId: leite.id, quantity: 0, unit: 'ml' }])).toThrow();
    expect(() => saveRecipe(db, { ...r, yieldQty: 0 }, [{ id: '', ingredientId: leite.id, quantity: 1, unit: 'ml' }])).toThrow();
  });

  it('duplica receita com novos itens apontando para os mesmos ingredientes', () => {
    let { db, recipes } = bakery();
    const { change, newId } = duplicateRecipe(db, recipes[0].id);
    db = applyChange(db, change);
    const a = db.recipeItems.filter((i) => i.recipeId === recipes[0].id);
    const b = db.recipeItems.filter((i) => i.recipeId === newId);
    expect(b.map((i) => i.ingredientId)).toEqual(a.map((i) => i.ingredientId));
    expect(b.every((i) => !a.some((x) => x.id === i.id))).toBe(true);
  });
});

describe('ATUALIZAÇÃO AUTOMÁTICA DE CUSTOS', () => {
  it('farinha R$ 89 → R$ 105 recalcula as 5 receitas que a usam e nenhuma outra', () => {
    let { db, farinha, recipes, semFarinha } = bakery();
    const before = new Map(allProducts(db).map((p) => [p.id, p]));
    const ch = saveIngredient(db, { ...db.ingredients.find((i) => i.id === farinha.id)!, purchasePrice: 105 }, '2026-02-01T00:00:00.000Z');
    db = applyChange(db, ch);

    // 1. custo por grama atualizado
    expect(costPerBase(db.ingredients.find((i) => i.id === farinha.id)!)!.toNumber()).toBe(0.0042);
    // 2–5. receitas recalculadas
    recipes.forEach((r, idx) => {
      const k = idx + 1;
      const rc = recipeCost(db, r, db.recipeItems.filter((i) => i.recipeId === r.id));
      const expectedTotal = 100 * k * 0.0042 + 250 * 0.006;
      expect(rc.totalCost).toBeCloseTo(expectedTotal, 12);
      expect(rc.unitCost).toBeCloseTo(expectedTotal / 10, 12);
      expect(rc.pricing!.salePrice).toBeCloseTo((expectedTotal / 10) * 3.33, 12);
      expect(rc.pricing!.salePrice).toBeGreaterThan(before.get(r.id)!.salePrice!);
    });
    // receita sem farinha não muda
    const after = allProducts(db).find((p) => p.id === semFarinha.id)!;
    expect(after.salePrice).toBe(before.get(semFarinha.id)!.salePrice);

    // histórico de preço do ingrediente
    const hist = db.ingredientPriceHistory.filter((h) => h.ingredientId === farinha.id);
    expect(hist).toHaveLength(2);
    expect(hist[1]).toMatchObject({ oldPrice: 89, newPrice: 105, oldCostPerBase: 0.00356, newCostPerBase: 0.0042 });
    // histórico de custo: exatamente as 5 receitas afetadas
    const ch2 = db.costHistory.filter((h) => h.date === '2026-02-01T00:00:00.000Z');
    expect(ch2.map((h) => h.productId).sort()).toEqual(recipes.map((r) => r.id).sort());
    expect(ch2.every((h) => h.newUnitCost > h.oldUnitCost)).toBe(true);
  });

  it('indicadores do painel refletem o aumento', () => {
    let { db, farinha } = bakery();
    const now = new Date().toISOString();
    db = applyChange(db, saveIngredient(db, { ...db.ingredients.find((i) => i.id === farinha.id)!, purchasePrice: 105 }, now));
    const alerts = priceIncreaseAlerts(db);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].ingredient.name).toBe('Farinha de trigo');
    expect(alerts[0].pct).toBeCloseTo(17.977528, 5);
    expect(alerts[0].affected).toBe(5);
    expect(productsWithCostIncrease(db)).toHaveLength(5);
  });

  it('alterar multiplicador da categoria atualiza preços', () => {
    let { db, padaria, recipes } = bakery();
    const before = allProducts(db).find((p) => p.id === recipes[0].id)!;
    db = applyChange(db, saveCategory(db, { ...padaria, multiplier: 4 }));
    const after = allProducts(db).find((p) => p.id === recipes[0].id)!;
    expect(after.salePrice).toBeCloseTo(before.unitCost! * 4, 12);
    expect(db.costHistory.some((h) => h.reason.includes('Multiplicador'))).toBe(true);
  });

  it('não permite excluir ingrediente em uso nem categoria em uso', () => {
    const { db, farinha, acucar, padaria } = bakery();
    expect(() => deleteIngredient(db, farinha.id)).toThrow(/Receita 1/);
    expect(() => deleteIngredient(db, acucar.id)).not.toThrow();
    expect(() => deleteCategory(db, padaria.id)).toThrow();
  });
});

describe('dados de exemplo, persistência e exportação', () => {
  it('seed é consistente e sem erros', () => {
    const db = buildSeed();
    expect(db.categories).toHaveLength(10);
    expect(db.recipes.length).toBeGreaterThanOrEqual(4);
    for (const r of db.recipes) expect(recipeCost(db, r, db.recipeItems.filter((i) => i.recipeId === r.id)).hasErrors).toBe(false);
    const refri = allProducts(db).find((p) => p.name.startsWith('Refrigerante lata'))!;
    expect(refri.unitCost).toBe(3);
    expect(refri.salePrice).toBe(6);
    expect(priceIncreaseAlerts(db).map((a) => a.ingredient.name).sort()).toEqual(['Farinha de trigo', 'Ovos']);
  });

  it('LocalRepository persiste e recarrega (simula fechar e abrir o app)', async () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } as Storage;
    const repo = new LocalRepository(storage);
    const db = buildSeed();
    await repo.replaceAll(db);
    const f = db.ingredients.find((i) => i.name === 'Farinha de trigo')!;
    await repo.commit(saveIngredient(db, { ...f, purchasePrice: 105 }));
    const reopened = await new LocalRepository(storage).load();
    expect(reopened!.ingredients.find((i) => i.id === f.id)!.purchasePrice).toBe(105);
    expect(reopened!.recipes).toHaveLength(db.recipes.length);
  });

  it('CSV no padrão brasileiro', () => {
    const db = buildSeed();
    const csv = toCSV(allProducts(db));
    expect(csv.split('\r\n')[0]).toBe('Produto;Tipo;Categoria;Custo unitário (R$);Multiplicador;Preço de venda (R$);Lucro bruto (R$)');
    expect(csv).toContain('"Refrigerante lata 350 ml";Revenda;"Bebidas de 350 ml";3,00;2,00;6,00;3,00');
  });
});
