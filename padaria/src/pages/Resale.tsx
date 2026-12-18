import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fmtBRL, fmtMult, multiplierExplanation, multiplierFor, priceFrom, resaleUnitCost } from '../lib/calc';
import { deleteResale, saveResale, uid } from '../lib/ops';
import type { ResaleProduct } from '../lib/types';
import { useStore } from '../store/Store';
import { Empty, Field, Modal, NumberInput, PageHeader, PriceResult, SearchBox, normalize, useConfirm } from '../components/ui';

export default function Resale() {
  const { db, run, toast } = useStore();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const { confirm, dialog } = useConfirm();

  const editingId = params.get('editar');
  const creating = params.get('novo') === '1';
  const editing = editingId ? db.resaleProducts.find((p) => p.id === editingId) : undefined;
  const close = () => setParams({});

  const rows = useMemo(() => {
    const n = normalize(q);
    return db.resaleProducts
      .filter((p) => !n || normalize(`${p.name} ${p.supplier}`).includes(n))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [db.resaleProducts, q]);

  const catName = (id: string) => db.categories.find((c) => c.id === id)?.name ?? '—';

  async function remove(p: ResaleProduct) {
    if (!(await confirm('Excluir produto', <>Tem certeza que deseja excluir <strong>{p.name}</strong>? Esta ação não pode ser desfeita.</>))) return;
    try {
      await run((d) => deleteResale(d, p.id));
      toast(`${p.name} excluído.`);
    } catch (e) {
      toast((e as Error).message, 'erro');
    }
  }

  return (
    <div>
      <PageHeader
        icon="🛒"
        title="Produtos de revenda"
        subtitle="Produtos comprados prontos e vendidos diretamente ao cliente. Informe quanto pagou e a categoria: o preço sai na hora."
        actions={<button className="btn-primary" onClick={() => setParams({ novo: '1' })}>＋ Novo produto</button>}
      />

      <div className="card">
        <div className="flex flex-wrap gap-3 mb-4">
          <SearchBox value={q} onChange={setQ} placeholder="Pesquisar produto ou fornecedor…" />
        </div>
        {rows.length === 0 ? (
          <Empty>{db.resaleProducts.length ? 'Nenhum produto encontrado.' : 'Nenhum produto de revenda cadastrado ainda.'}</Empty>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Produto</th><th>Categoria</th><th className="num">Valor pago</th><th className="num">Unid.</th>
                  <th className="num">Custo unitário</th><th className="num">Mult.</th><th className="num">Preço de venda</th><th className="text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const c = resaleUnitCost(p);
                  const m = multiplierFor(db.categories, p.categoryId, p.customMultiplier);
                  const pr = c ? priceFrom(c, m) : null;
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="font-bold text-lg">{p.name}</div>
                        {p.supplier && <div className="text-sm text-brown-500">{p.supplier}</div>}
                      </td>
                      <td>{catName(p.categoryId)}</td>
                      <td className="num">{fmtBRL(p.packagePrice)}</td>
                      <td className="num">{p.unitsPerPackage}</td>
                      <td className="num">{fmtBRL(pr?.unitCost)}</td>
                      <td className="num">{fmtMult(m)}{p.customMultiplier != null && <span title="Multiplicador personalizado"> ✱</span>}</td>
                      <td className="num font-extrabold text-leaf-700 text-lg">{fmtBRL(pr?.salePrice)}</td>
                      <td className="text-right whitespace-nowrap">
                        <button className="btn-secondary btn-sm" onClick={() => setParams({ editar: p.id })}>✏️ Editar</button>{' '}
                        <button className="btn-secondary btn-sm text-red-700" onClick={() => remove(p)} aria-label={`Excluir ${p.name}`}>🗑️</button>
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
        <ResaleForm
          initial={editing}
          onClose={close}
          onSave={async (p) => {
            await run((d) => saveResale(d, p));
            toast(editing ? 'Produto atualizado.' : 'Produto cadastrado.');
            close();
          }}
        />
      )}
      {dialog}
    </div>
  );
}

function ResaleForm({ initial, onClose, onSave }: { initial?: ResaleProduct; onClose: () => void; onSave: (p: ResaleProduct) => Promise<void> }) {
  const { db } = useStore();
  const cats = [...db.categories].sort((a, b) => a.position - b.position);
  const [p, setP] = useState<ResaleProduct>(
    initial ?? {
      id: uid(), name: '', categoryId: cats[0]?.id ?? '', supplier: '', packagePrice: 0, unitsPerPackage: 1,
      customMultiplier: null, notes: '', createdAt: '', updatedAt: '',
    },
  );
  const [price, setPrice] = useState<number | null>(initial ? initial.packagePrice : null);
  const [units, setUnits] = useState<number | null>(initial ? initial.unitsPerPackage : 1);
  const [useCustom, setUseCustom] = useState(initial?.customMultiplier != null);
  const [custom, setCustom] = useState<number | null>(initial?.customMultiplier ?? null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const cat = db.categories.find((c) => c.id === p.categoryId);
  const mult = useCustom && custom && custom > 0 ? custom : cat?.multiplier ?? 1;
  const unitCost = price != null && price >= 0 && units && units > 0 ? resaleUnitCost({ packagePrice: price, unitsPerPackage: units }) : null;
  const pricing = unitCost ? priceFrom(unitCost, mult) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!p.name.trim()) return setError('Informe o nome do produto.');
    if (price == null || price < 0) return setError('Informe o valor pago.');
    if (!units || units <= 0) return setError('A quantidade de unidades deve ser maior que zero.');
    if (useCustom && !(custom && custom > 0)) return setError('Informe um multiplicador personalizado maior que zero.');
    setSaving(true);
    try {
      await onSave({ ...p, name: p.name.trim(), packagePrice: price, unitsPerPackage: units, customMultiplier: useCustom ? custom : null });
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Modal title={initial ? `Editar: ${initial.name}` : 'Novo produto de revenda'} onClose={onClose} wide>
      <form onSubmit={submit} className="grid lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <Field label="1. Nome do produto">
            {(id) => <input id={id} className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="Ex.: Refrigerante lata 350 ml" autoFocus />}
          </Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="2. Quanto pagou (R$)" hint="Valor da unidade ou da embalagem/fardo">
              {(id) => <NumberInput id={id} prefix="R$" value={price} onChange={setPrice} placeholder="0,00" />}
            </Field>
            <Field label="Unidades na embalagem" hint="Ex.: fardo com 12 latas = 12">
              {(id) => <NumberInput id={id} value={units} onChange={setUnits} suffix="un" />}
            </Field>
          </div>
          <Field label="3. Categoria" hint={cat ? `Multiplicador da categoria: ${fmtMult(cat.multiplier)}` : undefined}>
            {(id) => (
              <select id={id} className="input" value={p.categoryId} onChange={(e) => setP({ ...p, categoryId: e.target.value })}>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name} — × {fmtMult(c.multiplier)}</option>)}
              </select>
            )}
          </Field>
          <div className="rounded-2xl bg-cream-100 p-4">
            <label className="flex items-center gap-3 text-lg font-bold cursor-pointer">
              <input type="checkbox" className="w-6 h-6 accent-leaf-600" checked={useCustom} onChange={(e) => setUseCustom(e.target.checked)} />
              Usar multiplicador diferente só para este produto
            </label>
            {useCustom && (
              <div className="mt-3">
                <NumberInput ariaLabel="Multiplicador personalizado" value={custom} onChange={setCustom} prefix="×" placeholder="2,00" />
              </div>
            )}
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Fornecedor (opcional)">
              {(id) => <input id={id} className="input" value={p.supplier} onChange={(e) => setP({ ...p, supplier: e.target.value })} />}
            </Field>
            <Field label="Custo unitário">
              {(id) => <input id={id} className="input bg-cream-100" readOnly value={unitCost ? fmtBRL(unitCost.toNumber()) : '—'} />}
            </Field>
          </div>
          <Field label="Observações">
            {(id) => <textarea id={id} className="input min-h-[80px]" value={p.notes} onChange={(e) => setP({ ...p, notes: e.target.value })} />}
          </Field>
        </div>

        <div className="space-y-4">
          <h3 className="text-xl font-extrabold text-brown-800">Resultado</h3>
          <PriceResult
            pricing={pricing}
            costLabel="Custo de aquisição"
            explanation={pricing && cat && (
              <>
                Este produto foi cadastrado na categoria <strong>{cat.name}</strong>, que utiliza multiplicador{' '}
                <strong>{fmtMult(mult)}</strong>{useCustom ? ' (personalizado)' : ''}. {multiplierExplanation(mult, 'custo de aquisição')}
              </>
            )}
          />
          {error && <p role="alert" className="rounded-2xl bg-red-50 border-2 border-red-200 text-red-800 p-4 text-lg">{error}</p>}
          <div className="flex flex-wrap gap-3 justify-end">
            <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
            <button type="submit" className="btn-primary" disabled={saving}>💾 Salvar produto</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
