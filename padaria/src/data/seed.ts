// Dados de exemplo para demonstrar o sistema. Gerados pelas próprias operações
// (ops.ts), então históricos e custos ficam coerentes com as regras reais.
import { applyChange, saveCategory, saveIngredient, saveRecipe, saveResale, uid } from '../lib/ops';
import type { Category, Database, Ingredient, Recipe, ResaleProduct, Unit } from '../lib/types';

export const DEFAULT_CATEGORIES: [string, number][] = [
  ['Bebidas de 350 ml', 2.0],
  ['Bebidas de 600 ml ou mais', 1.66],
  ['Cesta básica', 1.42],
  ['Mercearia', 1.66],
  ['Balas e chocolates', 2.0],
  ['Produção própria', 2.0],
  ['Produtos para revenda', 2.0],
  ['Padaria', 3.33],
  ['Confeitaria / festas', 3.0],
  ['Pão francês', 4.0],
];

export const INGREDIENT_CATEGORIES = [
  'Farinhas e grãos', 'Açúcares e adoçantes', 'Laticínios', 'Ovos', 'Gorduras e óleos',
  'Fermentos', 'Chocolates', 'Recheios e coberturas', 'Temperos', 'Carnes e frios', 'Embalagens', 'Outros',
];

export function emptyDatabase(): Database {
  return {
    categories: [], resaleProducts: [], ingredients: [], ingredientPriceHistory: [],
    recipes: [], recipeItems: [], costHistory: [], settings: { adminPin: '' },
  };
}

export function categoriesOnly(now = new Date().toISOString()): Database {
  let db = emptyDatabase();
  DEFAULT_CATEGORIES.forEach(([name, multiplier], position) => {
    const c: Category = { id: uid(), name, multiplier, position, updatedAt: now };
    db = applyChange(db, saveCategory(db, c, now));
  });
  return db;
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();

export function buildSeed(): Database {
  let db = categoriesOnly(daysAgo(60));
  const cat = (name: string) => db.categories.find((c) => c.name === name)!.id;

  const ing = (
    name: string, category: string, price: number, count: number, content: number, unit: Unit,
    packageType: string, supplier = '', equivalence: Ingredient['equivalence'] = null,
  ): Ingredient => ({
    id: uid(), name, category, supplier, packageType, packageCount: count, packageContent: content,
    purchaseUnit: unit, purchasePrice: price, equivalence, notes: '', createdAt: '', updatedAt: '',
  });

  const t0 = daysAgo(45);
  const farinha = ing('Farinha de trigo', 'Farinhas e grãos', 82, 1, 25, 'kg', 'saco', 'Moinho Central');
  const acucar = ing('Açúcar refinado', 'Açúcares e adoçantes', 22.5, 1, 5, 'kg', 'pacote');
  const choc = ing('Chocolate em gotas', 'Chocolates', 40, 1, 2, 'kg', 'pacote');
  const leite = ing('Leite integral', 'Laticínios', 6, 1, 1, 'L', 'caixa');
  const ovos = ing('Ovos', 'Ovos', 24, 1, 30, 'un', 'bandeja', 'Granja Boa Vista', { baseQty: 1, altUnit: 'g', altQty: 50 });
  const fermentoQ = ing('Fermento químico', 'Fermentos', 6.5, 1, 100, 'g', 'lata');
  const fermentoB = ing('Fermento biológico seco', 'Fermentos', 9, 1, 500, 'g', 'pacote');
  const sal = ing('Sal refinado', 'Temperos', 3, 1, 1, 'kg', 'pacote');
  const oleo = ing('Óleo de soja', 'Gorduras e óleos', 8, 1, 900, 'ml', 'garrafa');
  const manteiga = ing('Manteiga', 'Gorduras e óleos', 25, 1, 500, 'g', 'pote');
  const polvilho = ing('Polvilho azedo', 'Farinhas e grãos', 12, 1, 1, 'kg', 'pacote');
  const queijo = ing('Queijo minas meia cura', 'Laticínios', 45, 1, 1, 'kg', 'peça');
  const melhorador = ing('Melhorador de farinha', 'Fermentos', 18, 1, 1, 'kg', 'pacote');
  for (const i of [farinha, acucar, choc, leite, ovos, fermentoQ, fermentoB, sal, oleo, manteiga, polvilho, queijo, melhorador]) {
    db = applyChange(db, saveIngredient(db, i, t0));
  }

  const recipe = (name: string, category: string, yieldQty: number, yieldUnit: string, notes = ''): Recipe => ({
    id: uid(), name, categoryId: cat(category), customMultiplier: null, yieldQty, yieldUnit, notes, createdAt: '', updatedAt: '',
  });
  const item = (i: Ingredient, quantity: number, unit: Unit) => ({ id: '', ingredientId: i.id, quantity, unit });

  const t1 = daysAgo(40);
  const bolo = recipe('Bolo de chocolate', 'Padaria', 10, 'unidades', 'Assar a 180 °C por 40 minutos.');
  db = applyChange(db, saveRecipe(db, bolo, [
    item(farinha, 500, 'g'), item(acucar, 300, 'g'), item(choc, 200, 'g'),
    item(leite, 250, 'ml'), item(ovos, 4, 'un'), item(fermentoQ, 15, 'g'),
  ], t1));
  const paoQueijo = recipe('Pão de queijo', 'Padaria', 40, 'unidades');
  db = applyChange(db, saveRecipe(db, paoQueijo, [
    item(polvilho, 1, 'kg'), item(queijo, 500, 'g'), item(leite, 500, 'ml'),
    item(oleo, 250, 'ml'), item(ovos, 4, 'un'), item(sal, 15, 'g'),
  ], t1));
  const paoFrances = recipe('Pão francês', 'Pão francês', 200, 'unidades', 'Unidade de 50 g.');
  db = applyChange(db, saveRecipe(db, paoFrances, [
    item(farinha, 10, 'kg'), item(sal, 200, 'g'), item(fermentoB, 100, 'g'),
    item(melhorador, 100, 'g'), item(acucar, 100, 'g'),
  ], t1));
  const sonho = recipe('Sonho', 'Confeitaria / festas', 25, 'unidades');
  db = applyChange(db, saveRecipe(db, sonho, [
    item(farinha, 1, 'kg'), item(acucar, 150, 'g'), item(ovos, 150, 'g'), item(manteiga, 100, 'g'),
    item(leite, 400, 'ml'), item(fermentoB, 30, 'g'), item(oleo, 500, 'ml'),
  ], t1));

  const resale = (name: string, category: string, packagePrice: number, units: number, supplier = ''): ResaleProduct => ({
    id: uid(), name, categoryId: cat(category), supplier, packagePrice, unitsPerPackage: units,
    customMultiplier: null, notes: '', createdAt: '', updatedAt: '',
  });
  for (const p of [
    resale('Refrigerante lata 350 ml', 'Bebidas de 350 ml', 36, 12, 'Distribuidora Sul'),
    resale('Refrigerante 2 L', 'Bebidas de 600 ml ou mais', 54, 6, 'Distribuidora Sul'),
    resale('Barra de chocolate 90 g', 'Balas e chocolates', 40, 20),
    resale('Arroz tipo 1 5 kg', 'Cesta básica', 25.9, 1),
    resale('Café torrado 500 g', 'Mercearia', 16.8, 1),
  ]) {
    db = applyChange(db, saveResale(db, p, t1));
  }

  // Aumentos recentes de preço → demonstram o recálculo automático e os alertas.
  const f2 = db.ingredients.find((i) => i.id === farinha.id)!;
  db = applyChange(db, saveIngredient(db, { ...f2, purchasePrice: 89 }, daysAgo(3)));
  const o2 = db.ingredients.find((i) => i.id === ovos.id)!;
  db = applyChange(db, saveIngredient(db, { ...o2, purchasePrice: 26.5 }, daysAgo(1)));
  return db;
}
