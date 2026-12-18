import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  UNITS, allowedUnitsFor, fmtBRL, fmtBRLPrecise, fmtMult, fmtNum, fmtPct, itemsOf, multiplierExplanation, multiplierFor,
  recipeCost, type RecipeCost,
} from '../lib/calc';
import { deleteRecipe, duplicateRecipe, saveIngredient, saveRecipe, uid } from '../lib/ops';
import type { Recipe, RecipeItem, Unit } from '../lib/types';
import { useStore } from '../store/Store';
import { Empty, Field, NumberInput, PageHeader, PriceResult, SearchBox, Stat, normalize, useConfirm } from '../components/ui';
import { IngredientForm } from './Ingredients';

// ================================================================== lista

export function RecipesList() {
  const { db, run, toast } = useStore();
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const { confirm, dialog } = useConfirm();
  const catName = (id: string) => db.categories.find((c) => c.id === id)?.name ?? '—';

  const rows = useMemo(() => {
    const n = normalize(q);
    return db.recipes
      .filter((r) => !n || normalize(r.name).includes(n))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .map((r) => ({ r, rc: recipeCost(db, r, itemsOf(db, r.id)) }));
  }, [db, q]);

  async function dup(r: Recipe) {
    let newId = '';
    await run((d) => {
      const res = duplicateRecipe(d, r.id);
      newId = res.newId;
      return res.change;
    });
    toast('Receita duplicada. Ajuste o que for necessário.');
    nav(`/receitas/${newId}/editar`);
  }

  async function remove(r: Recipe) {
    if (!(await confirm('Excluir receita', <>Tem certeza que deseja excluir a receita <strong>{r.name}</strong>? Os ingredientes continuam no banco.</>))) return;
    await run((d) => deleteRecipe(d, r.id));
    toast('Receita excluída.');
  }

  return (
    <div>
      <PageHeader
        icon="🎂"
        title="Receitas e produtos produzidos"
        subtitle="Produtos feitos pela padaria. O custo é calculado com o preço atual de cada ingrediente do banco."
        actions={<Link to="/receitas/nova" className="btn-primary">＋ Nova receita</Link>}
      />
      <div className="card">
        <div className="flex flex-wrap gap-3 mb-4"><SearchBox value={q} onChange={setQ} placeholder="Pesquisar receita…" /></div>
        {rows.length === 0 ? <Empty>{db.recipes.length ? 'Nenhuma receita encontrada.' : 'Nenhuma receita cadastrada ainda.'}</Empty> : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Produto</th><th>Categoria</th><th className="num">Rendimento</th><th className="num">Custo da receita</th>
                  <th className="num">Custo unitário</th><th className="num">Mult.</th><th className="num">Preço sugerido</th><th className="text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ r, rc }) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={`/receitas/${r.id}`} className="font-bold text-lg text-brown-800 hover:underline">{r.name}</Link>
                      <div className="text-sm text-brown-500">{itemsOf(db, r.id).length} ingredientes{rc.hasErrors && <span className="text-red-700"> · ⚠️ verificar</span>}</div>
                    </td>
                    <td>{catName(r.categoryId)}</td>
                    <td className="num">{fmtNum(r.yieldQty)} {r.yieldUnit}</td>
                    <td className="num">{fmtBRL(rc.totalCost)}</td>
                    <td className="num">{fmtBRL(rc.unitCost)}</td>
                    <td className="num">{fmtMult(multiplierFor(db.categories, r.categoryId, r.customMultiplier))}</td>
                    <td className="num font-extrabold text-leaf-700 text-lg">{fmtBRL(rc.pricing?.salePrice)}</td>
                    <td className="text-right whitespace-nowrap">
                      <Link className="btn-secondary btn-sm" to={`/receitas/${r.id}`}>📄 Ficha</Link>{' '}
                      <Link className="btn-secondary btn-sm" to={`/receitas/${r.id}/editar`}>✏️ Editar</Link>{' '}
                      <button className="btn-secondary btn-sm" onClick={() => dup(r)} aria-label={`Duplicar ${r.name}`} title="Duplicar">⧉</button>{' '}
                      <button className="btn-secondary btn-sm text-red-700" onClick={() => remove(r)} aria-label={`Excluir ${r.name}`}>🗑️</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {dialog}
    </div>
  );
}

// ================================================================== tabela de custos (compartilhada)

function CostTable({ rc }: { rc: RecipeCost }) {
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead>
          <tr><th>Ingrediente</th><th className="num">Quantidade</th><th className="num">Custo por g/ml/un</th><th className="num">Custo na receita</th></tr>
        </thead>
        <tbody>
          {rc.items.map(({ item, ingredient, baseQty, costPerBase, cost, error }) => {
            const base = ingredient ? UNITS[ingredient.purchaseUnit].base : '';
            return (
              <tr key={item.id}>
                <td className="font-bold">{ingredient?.name ?? '—'}{error && <div className="text-sm text-red-700 font-normal">{error}</div>}</td>
                <td className="num">
                  {fmtNum(item.quantity)} {item.unit}
                  {baseQty != null && (item.unit !== base) && <div className="text-sm text-brown-500">= {fmtNum(baseQty)} {base}</div>}
                </td>
                <td className="num">{fmtBRLPrecise(costPerBase, 6)}{base && <span className="text-brown-500">/{base}</span>}</td>
                <td className="num font-bold">{fmtBRL(cost)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr><td colSpan={3} className="text-right font-extrabold text-lg">Custo total da receita</td><td className="num font-extrabold text-lg">{fmtBRL(rc.totalCost)}</td></tr>
        </tfoot>
      </table>
    </div>
  );
}

function Explanation({ recipe, rc, categoryName }: { recipe: Recipe; rc: RecipeCost; categoryName: string }) {
  if (!rc.pricing) return null;
  const p = rc.pricing;
  return (
    <div className="space-y-2 text-lg leading-relaxed">
      <p><strong>Como o sistema chegou ao resultado:</strong></p>
      <ol className="list-decimal pl-6 space-y-1">
        <li>Para cada ingrediente, multiplicou a quantidade usada pelo custo por grama, ml ou unidade do banco de ingredientes (preço atual).</li>
        <li>Somou todos os ingredientes: custo total da receita = <strong>{fmtBRL(rc.totalCost)}</strong>.</li>
        <li>Dividiu pelo rendimento: {fmtBRL(rc.totalCost)} ÷ {fmtNum(recipe.yieldQty)} {recipe.yieldUnit} = <strong>{fmtBRLPrecise(p.unitCost, 4)}</strong> por unidade.</li>
        <li>Aplicou o multiplicador da categoria <strong>{categoryName}</strong>{recipe.customMultiplier != null ? ' (personalizado)' : ''}:{' '}
          {fmtBRLPrecise(p.unitCost, 4)} × {fmtMult(p.multiplier)} = <strong>{fmtBRL(p.salePrice)}</strong>.</li>
      </ol>
      <p>{multiplierExplanation(p.multiplier, 'custo de produção')}</p>
    </div>
  );
}

// ================================================================== ficha técnica

export function RecipeDetail() {
  const { id } = useParams();
  const { db, run, toast } = useStore();
  const nav = useNavigate();
  const recipe = db.recipes.find((r) => r.id === id);
  if (!recipe) return <Empty>Receita não encontrada. <Link to="/receitas" className="underline">Voltar</Link></Empty>;
  const rc = recipeCost(db, recipe, itemsOf(db, recipe.id));
  const cat = db.categories.find((c) => c.id === recipe.categoryId);
  const history = db.costHistory.filter((h) => h.productId === recipe.id).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div>
      <PageHeader
        icon="📄"
        title={recipe.name}
        subtitle="Ficha técnica com custos atualizados automaticamente."
        actions={<>
          <Link to="/receitas" className="btn-secondary">← Voltar</Link>
          <button className="btn-secondary" onClick={() => window.print()}>🖨️ Imprimir ficha</button>
          <button className="btn-secondary" onClick={async () => {
            let newId = '';
            await run((d) => { const r = duplicateRecipe(d, recipe.id); newId = r.newId; return r.change; });
            toast('Receita duplicada.');
            nav(`/receitas/${newId}/editar`);
          }}>⧉ Duplicar</button>
          <Link to={`/receitas/${recipe.id}/editar`} className="btn-primary">✏️ Editar</Link>
        </>}
      />
      <div className="hidden print:block mb-4">
        <h1 className="text-3xl font-extrabold">Ficha técnica — {recipe.name}</h1>
        <p>Impresso em {new Date().toLocaleString('pt-BR')}</p>
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1fr)_400px] gap-6">
        <div className="space-y-6 min-w-0">
          <section className="card">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
              <Stat label="Categoria" value={<span className="text-lg">{cat?.name ?? '—'}</span>} />
              <Stat label="Rendimento" value={`${fmtNum(recipe.yieldQty)} ${recipe.yieldUnit}`} />
              <Stat label="Custo total" value={fmtBRL(rc.totalCost)} />
              <Stat label="Custo unitário" value={fmtBRL(rc.unitCost)} />
            </div>
            <h2 className="text-xl font-extrabold text-brown-800 mb-3">Ingredientes</h2>
            <CostTable rc={rc} />
            {recipe.notes && <div className="mt-5"><h3 className="font-extrabold text-lg">Observações / modo de preparo</h3><p className="text-lg whitespace-pre-wrap">{recipe.notes}</p></div>}
          </section>
          <section className="card">
            <Explanation recipe={recipe} rc={rc} categoryName={cat?.name ?? '—'} />
          </section>
          {history.length > 0 && (
            <section className="card print:hidden">
              <h2 className="text-xl font-extrabold text-brown-800 mb-3">Histórico de custos</h2>
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>Data</th><th>Motivo</th><th className="num">Custo unit.</th><th className="num">Preço de venda</th></tr></thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.id}>
                        <td className="whitespace-nowrap">{new Date(h.date).toLocaleDateString('pt-BR')}</td>
                        <td className="min-w-[200px]">{h.reason}</td>
                        <td className="num">{fmtBRL(h.oldUnitCost)} → <strong>{fmtBRL(h.newUnitCost)}</strong></td>
                        <td className="num">{fmtBRL(h.oldSalePrice)} → <strong>{fmtBRL(h.newSalePrice)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
        <aside>
          <PriceResult pricing={rc.pricing} costLabel="Custo unitário" />
        </aside>
      </div>
    </div>
  );
}

// ================================================================== editor

type DraftItem = { id: string; ingredientId: string; quantity: number | null; unit: Unit };

export function RecipeEditor() {
  const { id } = useParams();
  const { db, run, toast } = useStore();
  const nav = useNavigate();
  const existing = id ? db.recipes.find((r) => r.id === id) : undefined;
  const cats = [...db.categories].sort((a, b) => a.position - b.position);
  const ingredients = [...db.ingredients].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  const [recipe, setRecipe] = useState<Recipe>(
    existing ?? {
      id: uid(), name: '', categoryId: cats.find((c) => c.name === 'Padaria')?.id ?? cats[0]?.id ?? '', customMultiplier: null,
      yieldQty: 1, yieldUnit: 'unidades', notes: '', createdAt: '', updatedAt: '',
    },
  );
  const [yieldQty, setYieldQty] = useState<number | null>(existing?.yieldQty ?? null);
  const [useCustom, setUseCustom] = useState(existing?.customMultiplier != null);
  const [custom, setCustom] = useState<number | null>(existing?.customMultiplier ?? null);
  const [items, setItems] = useState<DraftItem[]>(
    existing ? itemsOf(db, existing.id).sort((a, b) => a.position - b.position).map((i) => ({ id: i.id, ingredientId: i.ingredientId, quantity: i.quantity, unit: i.unit }))
      : [{ id: uid(), ingredientId: '', quantity: null, unit: 'g' }],
  );
  const [newIngFor, setNewIngFor] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (id && !existing) return <Empty>Receita não encontrada.</Empty>;

  const draftRecipe: Recipe = { ...recipe, yieldQty: yieldQty ?? 0, customMultiplier: useCustom && custom && custom > 0 ? custom : null };
  const validItems: RecipeItem[] = items
    .filter((i) => i.ingredientId && i.quantity && i.quantity > 0)
    .map((i, position) => ({ id: i.id, recipeId: recipe.id, ingredientId: i.ingredientId, quantity: i.quantity!, unit: i.unit, position }));
  const rc = recipeCost(db, draftRecipe, validItems);
  const rowCost = new Map(rc.items.map((r) => [r.item.id, r]));
  const cat = db.categories.find((c) => c.id === recipe.categoryId);

  const update = (idx: number, patch: Partial<DraftItem>) => setItems((list) => list.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  const selectIngredient = (idx: number, ingredientId: string) => {
    const ing = db.ingredients.find((i) => i.id === ingredientId);
    const allowed = ing ? allowedUnitsFor(ing) : [];
    const cur = items[idx].unit;
    const base = ing ? UNITS[ing.purchaseUnit].base : 'g';
    update(idx, { ingredientId, unit: allowed.includes(cur) ? cur : base });
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!recipe.name.trim()) return setError('Informe o nome do produto.');
    if (!yieldQty || yieldQty <= 0) return setError('Informe quanto a receita produz (maior que zero).');
    if (useCustom && !(custom && custom > 0)) return setError('Informe o multiplicador personalizado ou desmarque a opção.');
    const filled = items.filter((i) => i.ingredientId || i.quantity);
    if (filled.some((i) => !i.ingredientId)) return setError('Selecione o ingrediente em todas as linhas preenchidas.');
    if (filled.some((i) => !i.quantity || i.quantity <= 0)) return setError('Informe a quantidade de todos os ingredientes.');
    setSaving(true);
    try {
      await run((d) => saveRecipe(d, { ...draftRecipe, name: recipe.name.trim() }, filled.map((i) => ({ id: i.id, ingredientId: i.ingredientId, quantity: i.quantity!, unit: i.unit }))));
      toast(existing ? 'Receita atualizada.' : 'Receita criada.');
      nav(`/receitas/${recipe.id}`);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader icon="🎂" title={existing ? `Editar: ${existing.name}` : 'Nova receita'} subtitle="Selecione os ingredientes do banco e informe as quantidades. O custo aparece na hora."
        actions={<Link to={existing ? `/receitas/${existing.id}` : '/receitas'} className="btn-secondary">← Voltar</Link>} />
      <form onSubmit={submit} className="grid xl:grid-cols-[minmax(0,1fr)_400px] gap-6">
        <div className="space-y-6 min-w-0">
          <section className="card space-y-4">
            <h2 className="text-xl font-extrabold text-brown-800">1. Produto</h2>
            <Field label="Nome do produto">
              {(fid) => <input id={fid} className="input" value={recipe.name} onChange={(e) => setRecipe({ ...recipe, name: e.target.value })} placeholder="Ex.: Bolo de chocolate" />}
            </Field>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Categoria de precificação">
                {(fid) => (
                  <select id={fid} className="input" value={recipe.categoryId} onChange={(e) => setRecipe({ ...recipe, categoryId: e.target.value })}>
                    {cats.map((c) => <option key={c.id} value={c.id}>{c.name} — × {fmtMult(c.multiplier)}</option>)}
                  </select>
                )}
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="A receita rende">
                  {(fid) => <NumberInput id={fid} value={yieldQty} onChange={setYieldQty} placeholder="Ex.: 10" />}
                </Field>
                <Field label="Unidade">
                  {(fid) => <>
                    <input id={fid} className="input" list="yield-units" value={recipe.yieldUnit} onChange={(e) => setRecipe({ ...recipe, yieldUnit: e.target.value })} />
                    <datalist id="yield-units">{['unidades', 'kg', 'porções', 'fatias', 'formas', 'cento'].map((u) => <option key={u} value={u} />)}</datalist>
                  </>}
                </Field>
              </div>
            </div>
            <label className="flex items-center gap-3 text-lg font-bold cursor-pointer">
              <input type="checkbox" className="w-6 h-6 accent-leaf-600" checked={useCustom} onChange={(e) => setUseCustom(e.target.checked)} />
              Usar multiplicador diferente só para este produto
            </label>
            {useCustom && <NumberInput ariaLabel="Multiplicador personalizado" value={custom} onChange={setCustom} prefix="×" className="max-w-xs" />}
          </section>

          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-xl font-extrabold text-brown-800">2. Ingredientes</h2>
              <span className="text-brown-500">Preços vêm do banco de ingredientes</span>
            </div>
            <div className="space-y-3">
              {items.map((it, idx) => {
                const ing = db.ingredients.find((i) => i.id === it.ingredientId);
                const units = ing ? allowedUnitsFor(ing) : (['g'] as Unit[]);
                const rcRow = rowCost.get(it.id);
                return (
                  <div key={it.id} className="rounded-2xl border-2 border-cream-200 bg-cream-50 p-3 grid gap-3 grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_auto] items-end">
                    <div className="col-span-full">
                      <label className="label text-sm" htmlFor={`ing-${it.id}`}>Ingrediente</label>
                      <select id={`ing-${it.id}`} className="input" value={it.ingredientId} onChange={(e) => {
                        if (e.target.value === '__novo') setNewIngFor(idx);
                        else selectIngredient(idx, e.target.value);
                      }}>
                        <option value="">Selecione…</option>
                        {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                        <option value="__novo">＋ Cadastrar novo ingrediente…</option>
                      </select>
                    </div>
                    <div>
                      <label className="label text-sm" htmlFor={`qty-${it.id}`}>Quantidade</label>
                      <NumberInput id={`qty-${it.id}`} value={it.quantity} onChange={(v) => update(idx, { quantity: v })} />
                    </div>
                    <div>
                      <label className="label text-sm" htmlFor={`un-${it.id}`}>Unidade</label>
                      <select id={`un-${it.id}`} className="input" value={it.unit} onChange={(e) => update(idx, { unit: e.target.value as Unit })} disabled={!ing}>
                        {units.map((u) => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </div>
                    <div className="text-right col-span-1">
                      <div className="label text-sm">Custo</div>
                      <div className="text-xl font-extrabold tabular-nums min-h-[52px] flex items-center justify-end">{fmtBRL(rcRow?.cost)}</div>
                    </div>
                    <button type="button" className="btn-secondary btn-sm text-red-700 self-end mb-1" aria-label="Remover ingrediente"
                      onClick={() => setItems((l) => l.filter((_, i) => i !== idx))}>✕</button>
                    {rcRow?.error && <div className="col-span-full text-red-700">{rcRow.error}</div>}
                    {ing && rcRow?.costPerBase != null && !rcRow.error && (
                      <div className="col-span-full text-sm text-brown-500">
                        {fmtNum(it.quantity)} {it.unit}{rcRow.baseQty != null && it.unit !== UNITS[ing.purchaseUnit].base && ` (${fmtNum(rcRow.baseQty)} ${UNITS[ing.purchaseUnit].base})`} × {fmtBRLPrecise(rcRow.costPerBase, 6)}/{UNITS[ing.purchaseUnit].base} = {fmtBRLPrecise(rcRow.cost, 4)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <button type="button" className="btn-secondary mt-4 w-full sm:w-auto" onClick={() => setItems((l) => [...l, { id: uid(), ingredientId: '', quantity: null, unit: 'g' }])}>
              ＋ Adicionar ingrediente
            </button>
          </section>

          <section className="card">
            <Field label="Observações / modo de preparo">
              {(fid) => <textarea id={fid} className="input min-h-[100px]" value={recipe.notes} onChange={(e) => setRecipe({ ...recipe, notes: e.target.value })} />}
            </Field>
          </section>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-6 self-start">
          <h2 className="text-xl font-extrabold text-brown-800">3. Resultado</h2>
          <PriceResult
            pricing={rc.pricing}
            costLabel="Custo unitário"
            extra={<>
              <Stat label="Custo total da receita" value={fmtBRL(rc.totalCost)} />
              <Stat label="Quantidade produzida" value={yieldQty ? `${fmtNum(yieldQty)} ${recipe.yieldUnit}` : '—'} />
            </>}
            explanation={rc.pricing && cat && (
              <>Custo total {fmtBRL(rc.totalCost)} ÷ {fmtNum(yieldQty)} = {fmtBRLPrecise(rc.pricing.unitCost, 4)} por unidade. Categoria <strong>{cat.name}</strong>,
                multiplicador {fmtMult(rc.pricing.multiplier)} (acréscimo de {fmtPct(rc.pricing.markupPct)}).</>
            )}
          />
          {error && <p role="alert" className="rounded-2xl bg-red-50 border-2 border-red-200 text-red-800 p-4 text-lg">{error}</p>}
          <button type="submit" className="btn-primary w-full text-xl" disabled={saving}>💾 Salvar receita</button>
        </aside>
      </form>

      {newIngFor != null && (
        <IngredientForm
          onClose={() => setNewIngFor(null)}
          onSave={async (ing) => {
            await run((d) => saveIngredient(d, ing));
            toast('Ingrediente cadastrado.');
            const idx = newIngFor;
            setNewIngFor(null);
            update(idx, { ingredientId: ing.id, unit: UNITS[ing.purchaseUnit].base });
          }}
        />
      )}
    </div>
  );
}
