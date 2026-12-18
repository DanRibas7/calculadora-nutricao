import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BASE_LABEL, UNITS, baseUnitOf, costPerBase, describePurchase, fmtBRL, fmtBRLPrecise, fmtDate, fmtNum, totalBaseQty,
} from '../lib/calc';
import { deleteIngredient, recipesUsingIngredient, saveIngredient, uid } from '../lib/ops';
import type { Ingredient, Unit } from '../lib/types';
import { INGREDIENT_CATEGORIES } from '../data/seed';
import { useStore } from '../store/Store';
import { Empty, Field, Modal, NumberInput, PageHeader, SearchBox, Variation, normalize, useConfirm } from '../components/ui';

export default function Ingredients() {
  const { db, run, toast } = useStore();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const { confirm, dialog } = useConfirm();

  const editing = params.get('editar') ? db.ingredients.find((i) => i.id === params.get('editar')) : undefined;
  const creating = params.get('novo') === '1';
  const historyOf = params.get('historico') ? db.ingredients.find((i) => i.id === params.get('historico')) : undefined;
  const close = () => setParams({});

  const categories = useMemo(() => [...new Set(db.ingredients.map((i) => i.category).filter(Boolean))].sort(), [db.ingredients]);
  const rows = useMemo(() => {
    const n = normalize(q);
    return db.ingredients
      .filter((i) => (!n || normalize(`${i.name} ${i.supplier} ${i.category}`).includes(n)) && (!cat || i.category === cat))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [db.ingredients, q, cat]);

  async function remove(i: Ingredient) {
    const used = recipesUsingIngredient(db, i.id);
    if (used.length) {
      toast(`Não é possível excluir: ${i.name} é usado em ${used.map((r) => r.name).join(', ')}.`, 'erro');
      return;
    }
    if (!(await confirm('Excluir ingrediente', <>Tem certeza que deseja excluir <strong>{i.name}</strong> e todo o seu histórico de preços?</>))) return;
    try {
      await run((d) => deleteIngredient(d, i.id));
      toast(`${i.name} excluído.`);
    } catch (e) {
      toast((e as Error).message, 'erro');
    }
  }

  return (
    <div>
      <PageHeader
        icon="🧂"
        title="Banco de ingredientes"
        subtitle="Cadastre cada ingrediente uma única vez. As receitas usam estes valores e são recalculadas sozinhas quando um preço muda."
        actions={<>
          <Link to="/atualizar" className="btn-secondary">💲 Atualização rápida</Link>
          <button className="btn-primary" onClick={() => setParams({ novo: '1' })}>＋ Novo ingrediente</button>
        </>}
      />
      <div className="card">
        <div className="flex flex-wrap gap-3 mb-4">
          <SearchBox value={q} onChange={setQ} placeholder="Pesquisar ingrediente…" />
          <select className="input w-auto min-w-[200px]" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filtrar por categoria">
            <option value="">Todas as categorias</option>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        {rows.length === 0 ? <Empty>{db.ingredients.length ? 'Nenhum ingrediente encontrado.' : 'Nenhum ingrediente cadastrado ainda.'}</Empty> : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Ingrediente</th><th>Compra</th><th className="num">Valor pago</th><th className="num">Custo por g / ml / un</th>
                  <th>Atualizado</th><th className="num">Receitas</th><th className="text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((i) => {
                  const cpb = costPerBase(i);
                  const used = recipesUsingIngredient(db, i.id).length;
                  return (
                    <tr key={i.id}>
                      <td>
                        <div className="font-bold text-lg">{i.name}</div>
                        <div className="text-sm text-brown-500">{[i.category, i.supplier].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td>{describePurchase(i)}</td>
                      <td className="num">{fmtBRL(i.purchasePrice)}</td>
                      <td className="num font-bold">{fmtBRLPrecise(cpb?.toNumber())} <span className="font-normal text-brown-500">/{baseUnitOf(i)}</span></td>
                      <td className="whitespace-nowrap">{fmtDate(i.updatedAt)}</td>
                      <td className="num">{used}</td>
                      <td className="text-right whitespace-nowrap">
                        <button className="btn-secondary btn-sm" onClick={() => setParams({ editar: i.id })}>✏️ Editar</button>{' '}
                        <button className="btn-secondary btn-sm" onClick={() => setParams({ historico: i.id })} aria-label={`Histórico de ${i.name}`}>🕑</button>{' '}
                        <button className="btn-secondary btn-sm text-red-700" onClick={() => remove(i)} aria-label={`Excluir ${i.name}`}>🗑️</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {(creating || editing) && (
        <IngredientForm
          initial={editing}
          onClose={close}
          onSave={async (i) => {
            const n = editing ? recipesUsingIngredient(db, i.id).length : 0;
            await run((d) => saveIngredient(d, i));
            toast(editing ? `Ingrediente atualizado.${n ? ` ${n} receita(s) recalculada(s).` : ''}` : 'Ingrediente cadastrado.');
            close();
          }}
        />
      )}
      {historyOf && <PriceHistoryModal ingredient={historyOf} onClose={close} />}
      {dialog}
    </div>
  );
}

const PACKAGE_TYPES = ['unidade', 'pacote', 'saco', 'caixa', 'lata', 'garrafa', 'fardo', 'bandeja', 'pote', 'balde', 'galão', 'peça'];

export function IngredientForm({ initial, onClose, onSave }: { initial?: Ingredient; onClose: () => void; onSave: (i: Ingredient) => Promise<void> }) {
  const { db } = useStore();
  const [ing, setIng] = useState<Ingredient>(
    initial ?? {
      id: uid(), name: '', category: '', supplier: '', packageType: 'pacote', packageCount: 1, packageContent: 0,
      purchaseUnit: 'kg', purchasePrice: 0, equivalence: null, notes: '', createdAt: '', updatedAt: '',
    },
  );
  const [price, setPrice] = useState<number | null>(initial?.purchasePrice ?? null);
  const [count, setCount] = useState<number | null>(initial?.packageCount ?? 1);
  const [content, setContent] = useState<number | null>(initial?.packageContent ?? null);
  const [useEq, setUseEq] = useState(initial?.equivalence != null);
  const [eqAlt, setEqAlt] = useState<number | null>(initial?.equivalence?.altQty ?? null);
  const [eqAltUnit, setEqAltUnit] = useState<'g' | 'ml' | 'un'>(initial?.equivalence?.altUnit ?? 'g');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const draft: Ingredient = { ...ing, purchasePrice: price ?? 0, packageCount: count ?? 0, packageContent: content ?? 0 };
  const base = UNITS[ing.purchaseUnit].base;
  const total = totalBaseQty(draft);
  const cpb = price != null && price >= 0 ? costPerBase(draft) : null;
  const sample = base === 'un' ? 1 : 100;
  const altOptions = (['g', 'ml', 'un'] as const).filter((u) => u !== base);
  const effectiveAlt = altOptions.includes(eqAltUnit as never) ? eqAltUnit : altOptions[0];
  const categories = [...new Set([...INGREDIENT_CATEGORIES, ...db.ingredients.map((i) => i.category).filter(Boolean)])];
  const usedIn = initial ? recipesUsingIngredient(db, initial.id) : [];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!ing.name.trim()) return setError('Informe o nome do ingrediente.');
    if (price == null || price < 0) return setError('Informe o valor pago na compra.');
    if (!count || count <= 0) return setError('A quantidade de embalagens deve ser maior que zero.');
    if (!content || content <= 0) return setError('Informe a quantidade comprada (maior que zero).');
    if (useEq && !(eqAlt && eqAlt > 0)) return setError('Informe a equivalência (maior que zero) ou desmarque a opção.');
    setSaving(true);
    try {
      await onSave({ ...draft, name: ing.name.trim(), equivalence: useEq ? { baseQty: 1, altUnit: effectiveAlt, altQty: eqAlt! } : null });
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Modal title={initial ? `Editar: ${initial.name}` : 'Novo ingrediente'} onClose={onClose} wide>
      <form onSubmit={submit} className="grid lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <Field label="Nome do ingrediente">
            {(id) => <input id={id} className="input" value={ing.name} onChange={(e) => setIng({ ...ing, name: e.target.value })} placeholder="Ex.: Farinha de trigo" autoFocus />}
          </Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Categoria">
              {(id) => <>
                <input id={id} className="input" list="ing-cats" value={ing.category} onChange={(e) => setIng({ ...ing, category: e.target.value })} placeholder="Ex.: Farinhas e grãos" />
                <datalist id="ing-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
              </>}
            </Field>
            <Field label="Fornecedor (opcional)">
              {(id) => <input id={id} className="input" value={ing.supplier} onChange={(e) => setIng({ ...ing, supplier: e.target.value })} />}
            </Field>
          </div>

          <fieldset className="rounded-2xl bg-cream-100 p-4 space-y-4">
            <legend className="sr-only">Dados da compra</legend>
            <div className="text-lg font-extrabold text-brown-800">Dados da compra</div>
            <Field label="Valor total pago (R$)">
              {(id) => <NumberInput id={id} prefix="R$" value={price} onChange={setPrice} placeholder="0,00" />}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nº de embalagens">
                {(id) => <NumberInput id={id} value={count} onChange={setCount} />}
              </Field>
              <Field label="Tipo de embalagem">
                {(id) => <>
                  <input id={id} className="input" list="pkg-types" value={ing.packageType} onChange={(e) => setIng({ ...ing, packageType: e.target.value })} />
                  <datalist id="pkg-types">{PACKAGE_TYPES.map((c) => <option key={c} value={c} />)}</datalist>
                </>}
              </Field>
              <Field label="Conteúdo de cada embalagem">
                {(id) => <NumberInput id={id} value={content} onChange={setContent} placeholder="Ex.: 25" />}
              </Field>
              <Field label="Unidade de medida">
                {(id) => (
                  <select id={id} className="input" value={ing.purchaseUnit} onChange={(e) => setIng({ ...ing, purchaseUnit: e.target.value as Unit })}>
                    {(Object.keys(UNITS) as Unit[]).map((u) => <option key={u} value={u}>{UNITS[u].label}</option>)}
                  </select>
                )}
              </Field>
            </div>
          </fieldset>

          <div className="rounded-2xl border-2 border-cream-200 p-4">
            <label className="flex items-center gap-3 text-lg font-bold cursor-pointer">
              <input type="checkbox" className="w-6 h-6 accent-leaf-600" checked={useEq} onChange={(e) => setUseEq(e.target.checked)} />
              Informar equivalência (opcional)
            </label>
            <p className="hint">
              O sistema não converte massa ↔ volume ↔ unidade sozinho (depende de cada ingrediente).
              Ex.: 1 ovo = 50 g, ou 1 ml de mel = 1,4 g.
            </p>
            {useEq && (
              <div className="mt-3 flex flex-wrap items-center gap-3 text-lg">
                <span className="font-bold">1 {base} =</span>
                <NumberInput ariaLabel="Quantidade equivalente" value={eqAlt} onChange={setEqAlt} className="w-36" />
                <select className="input w-auto" value={effectiveAlt} onChange={(e) => setEqAltUnit(e.target.value as 'g' | 'ml' | 'un')} aria-label="Unidade equivalente">
                  {altOptions.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            )}
          </div>
          <Field label="Observações">
            {(id) => <textarea id={id} className="input min-h-[70px]" value={ing.notes} onChange={(e) => setIng({ ...ing, notes: e.target.value })} />}
          </Field>
        </div>

        <div className="space-y-4">
          <h3 className="text-xl font-extrabold text-brown-800">Conversão automática</h3>
          {cpb && total.gt(0) ? (
            <div className="rounded-3xl bg-gradient-to-br from-leaf-50 to-white border-2 border-leaf-100 p-5 space-y-3 text-lg">
              <div>
                <span className="text-brown-600">Quantidade total: </span>
                <strong>{fmtNum(count)} × {fmtNum(content)} {ing.purchaseUnit} = {fmtNum(total.toNumber())} {base === 'un' ? 'unidades' : base === 'g' ? 'gramas' : 'ml'}</strong>
              </div>
              <div className="rounded-2xl bg-leaf-700 text-white p-5 text-center">
                <div className="font-semibold opacity-90">Custo por {BASE_LABEL[base]}</div>
                <div className="text-4xl font-extrabold mt-1">{fmtBRLPrecise(cpb.toNumber(), 6)}</div>
                <div className="opacity-90 mt-1">{fmtBRL(price)} ÷ {fmtNum(total.toNumber())} {base}</div>
              </div>
              <div>
                Exemplo: <strong>{fmtNum(sample)} {base}</strong> custa{' '}
                <strong>{fmtBRLPrecise(cpb.times(sample).toNumber(), 4)}</strong>
                {base !== 'un' && <> · 1 {base === 'g' ? 'kg' : 'L'} custa <strong>{fmtBRL(cpb.times(1000).toNumber())}</strong></>}
              </div>
              {useEq && eqAlt && eqAlt > 0 && (
                <div>Com a equivalência, 1 {effectiveAlt} custa <strong>{fmtBRLPrecise(cpb.div(eqAlt).toNumber(), 6)}</strong>.</div>
              )}
            </div>
          ) : (
            <div className="rounded-3xl border-2 border-dashed border-cream-300 bg-cream-50 p-6 text-lg text-brown-500 text-center">
              Informe o valor pago e a quantidade para calcular o custo por grama, ml ou unidade.
            </div>
          )}
          {initial && cpb && costPerBase(initial) && !costPerBase(initial)!.eq(cpb) && (
            <div className="rounded-2xl bg-amber-50 border-2 border-amber-200 p-4 text-lg">
              Custo anterior: {fmtBRLPrecise(costPerBase(initial)!.toNumber(), 6)} → novo: <strong>{fmtBRLPrecise(cpb.toNumber(), 6)}</strong>{' '}
              <Variation from={costPerBase(initial)!.toNumber()} to={cpb.toNumber()} />
              {usedIn.length > 0 && (
                <p className="mt-2">Ao salvar, <strong>{usedIn.length} receita(s)</strong> serão recalculadas: {usedIn.map((r) => r.name).join(', ')}.</p>
              )}
            </div>
          )}
          {error && <p role="alert" className="rounded-2xl bg-red-50 border-2 border-red-200 text-red-800 p-4 text-lg">{error}</p>}
          <div className="flex flex-wrap gap-3 justify-end">
            <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
            <button type="submit" className="btn-primary" disabled={saving}>💾 Salvar ingrediente</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export function PriceHistoryModal({ ingredient, onClose }: { ingredient: Ingredient; onClose: () => void }) {
  const { db } = useStore();
  const list = db.ingredientPriceHistory.filter((h) => h.ingredientId === ingredient.id).sort((a, b) => b.date.localeCompare(a.date));
  const base = baseUnitOf(ingredient);
  return (
    <Modal title={`Histórico de preços: ${ingredient.name}`} onClose={onClose}>
      {list.length === 0 ? <Empty>Sem histórico.</Empty> : (
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Data</th><th>Compra</th><th className="num">Valor pago</th><th className="num">Custo/{base}</th><th>Variação</th></tr></thead>
            <tbody>
              {list.map((h) => (
                <tr key={h.id}>
                  <td className="whitespace-nowrap">{fmtDate(h.date, true)}</td>
                  <td>{h.purchaseDesc}</td>
                  <td className="num">{fmtBRL(h.newPrice)}</td>
                  <td className="num">{fmtBRLPrecise(h.newCostPerBase, 6)}</td>
                  <td>{h.oldCostPerBase == null ? <span className="badge bg-cream-200">cadastro</span> : <Variation from={h.oldCostPerBase} to={h.newCostPerBase} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
