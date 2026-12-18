// Modelo de dados do sistema. Todas as entidades têm id (uuid) e datas ISO.

/** Dimensão física de uma quantidade. Nunca convertemos entre dimensões sem equivalência informada. */
export type Dimension = 'massa' | 'volume' | 'contagem';

/** Unidades aceitas. A unidade-base de cada dimensão é g, ml ou un. */
export type Unit = 'kg' | 'g' | 'mg' | 'L' | 'ml' | 'un' | 'dz';

export interface Category {
  id: string;
  name: string;
  multiplier: number;
  /** Ordem de exibição */
  position: number;
  updatedAt: string;
}

export interface ResaleProduct {
  id: string;
  name: string;
  categoryId: string;
  supplier: string;
  /** Valor pago pela embalagem/lote */
  packagePrice: number;
  /** Quantas unidades vêm na embalagem/lote */
  unitsPerPackage: number;
  /** Multiplicador próprio; null = usa o da categoria */
  customMultiplier: number | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

/** Equivalência opcional entre a unidade-base do ingrediente e outra dimensão.
 *  Ex.: ovo (base un): 1 un = 50 g  ->  { baseQty: 1, altUnit: 'g', altQty: 50 } */
export interface Equivalence {
  baseQty: number;
  altUnit: 'g' | 'ml' | 'un';
  altQty: number;
}

export interface Ingredient {
  id: string;
  name: string;
  category: string;
  supplier: string;
  /** Tipo de embalagem (pacote, saco, caixa, lata, fardo...) — descritivo */
  packageType: string;
  /** Número de embalagens compradas */
  packageCount: number;
  /** Conteúdo de cada embalagem, na unidade purchaseUnit */
  packageContent: number;
  purchaseUnit: Unit;
  /** Valor total pago na compra (todas as embalagens) */
  purchasePrice: number;
  equivalence: Equivalence | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface IngredientPriceHistory {
  id: string;
  ingredientId: string;
  date: string;
  oldPrice: number | null;
  newPrice: number;
  /** custo por unidade-base (g, ml, un) antes e depois */
  oldCostPerBase: number | null;
  newCostPerBase: number;
  /** descrição da compra no momento (ex.: "1 × 25 kg") */
  purchaseDesc: string;
}

export interface RecipeItem {
  id: string;
  recipeId: string;
  /** Referência ao ingrediente — o preço NUNCA é copiado */
  ingredientId: string;
  quantity: number;
  unit: Unit;
  position: number;
}

export interface Recipe {
  id: string;
  name: string;
  categoryId: string;
  customMultiplier: number | null;
  yieldQty: number;
  yieldUnit: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type ProductKind = 'revenda' | 'receita';

/** Registro de mudança de custo/preço de um produto (revenda ou receita). */
export interface CostHistory {
  id: string;
  productKind: ProductKind;
  productId: string;
  productName: string;
  date: string;
  oldUnitCost: number;
  newUnitCost: number;
  oldSalePrice: number;
  newSalePrice: number;
  reason: string;
}

export interface Settings {
  /** PIN de administrador para alterar multiplicadores. Vazio = sem PIN. */
  adminPin: string;
}

export interface Database {
  categories: Category[];
  resaleProducts: ResaleProduct[];
  ingredients: Ingredient[];
  ingredientPriceHistory: IngredientPriceHistory[];
  recipes: Recipe[];
  recipeItems: RecipeItem[];
  costHistory: CostHistory[];
  settings: Settings;
}

export type TableName = Exclude<keyof Database, 'settings'>;
