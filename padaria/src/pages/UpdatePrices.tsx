import { useMemo, useState } from 'react';
import { BASE_LABEL, baseUnitOf, costPerBase, describePurchase, fmtBRL, fmtBRLPrecise, fmtDate, resaleUnitCost } from '../lib/calc';
import { applyChange, saveIngredient, saveResale } from '../lib/ops';
import type { CostHistory, Database } from '../lib/types';
import { useStore } from '../store/Store';
import { NumberInput, PageHeader, SearchBox, Variation, normalize } from '../components/ui';

export default function UpdatePrices() {
  const { db, run, toast } = useStore();
  const [tab, setTab] = useState<'ingredientes' | 'revenda'>('ingredientes');
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState<Record<string, number | null>>({});
  const [result, setResult] = useState<CostHistory[] | null>(null);
  const [saving, setSaving] = useState(false);

  const n = normalize(q);
  const ings = useMemo(() => db.ingredients.filter((i) => !n || normalize(i.name).includes(n)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [db.ingredients, n]);
  const resale = useMemo(() => db.resaleProducts.filter((p) => !n || normalize(p.name).includes(n)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [db.resaleProducts, n]);

  const pending = Object.entries(draft).filter(([id, v]) => {
    if (v == null || v < 0) return false;
    const i = db.ingredients.find((x) => x.id === id);
    if (i) return i.purchasePrice !== v;
    const p = db.resaleProducts.find((x) => x.id === id);
    return p ? p.packagePrice !== v : false;
  });

  async function saveAll() {
    if (!pending.length) return;
    setSaving(true);
    const now = new Date().toISOString();
    let produced: CostHistory[] = [];
    try {
      await run((d) => {
        // Aplica todas as alterações em sequência num único lote.
        let cur: Database = d;
        const total = { upsert: {} as Record<string, unknown[]>, remove: {} };
        for (const [id, v] of pending) {
          const i = cur.ingredients.find((x) => x.id === id);
          const p = cur.resaleProducts.find((x) => x.id === id);
          const ch = i ? saveIngredient(cur, { ...i, purchasePrice: v! }, now) : saveResale(cur, { ...p!, packagePrice: v! }, now);
          cur = applyChange(cur, ch);
          for (const [t, rows] of Object.entries(ch.upsert)) total.upsert[t] = [...(total.upsert[t] ?? []), ...(rows as unknown[])];
          produced = [...produced, ...((ch.upsert.costHistory ?? []) as CostHistory[])];
        }
        return total as never;
      });
      toast(`${pending.length} valor(es) atualizado(s). Custos e preços recalculados.`);
      setResult(produced);
      setDraft({});
    } catch (e) {
      toast((e as Error).message, 'erro');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader icon="💲" title="Atualizar valores de compra"
        subtitle="Digite o novo valor pago. Ao salvar, todas as receitas que usam o ingrediente são recalculadas automaticamente." />

      {result && (
        <section className="card mb-6 border-leaf-100 bg-leaf-50">
          <div className="flex justify-between items-start gap-4">
            <h2 className="text-xl font-extrabold text-leaf-700">✅ Recálculo automático concluído</h2>
            <button className="btn-secondary btn-sm" onClick={() => setResult(null)}>Fechar</button>
          </div>
          {result.length === 0 ? <p className="text-lg mt-2">Nenhum preço de venda foi alterado.</p> : (
            <ul className="mt-3 space-y-1 text-lg">
              {result.map((h) => (
                <li key={h.id}><strong>{h.productName}</strong>: custo {fmtBRL(h.oldUnitCost)} → {fmtBRL(h.newUnitCost)} · preço {fmtBRL(h.oldSalePrice)} → <strong>{fmtBRL(h.newSalePrice)}</strong> <Variation from={h.oldSalePrice} to={h.newSalePrice} /></li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="card">
        <div className="flex flex-wrap gap-3 mb-4">
          <div className="flex rounded-2xl bg-cream-100 p-1" role="tablist">
            {(['ingredientes', 'revenda'] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                className={`px-5 py-2.5 rounded-xl text-lg font-bold ${tab === t ? 'bg-white shadow text-brown-900' : 'text-brown-600'}`}>
                {t === 'ingredientes' ? '🧂 Ingredientes' : '🛒 Revenda'}
              </button>
            ))}
          </div>
          <SearchBox value={q} onChange={setQ} placeholder="Pesquisar…" />
          <button className="btn-primary" disabled={!pending.length || saving} onClick={saveAll}>
            💾 Salvar {pending.length ? `${pending.length} alteração(ões)` : 'alterações'}
          </button>
        </div>

        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{tab === 'ingredientes' ? 'Ingrediente' : 'Produto'}</th><th>Compra</th><th className="num">Valor atual</th>
                <th>Novo valor pago</th><th className="num">{tab === 'ingredientes' ? 'Novo custo/unid. base' : 'Novo custo unitário'}</th>
              </tr>
            </thead>
            <tbody>
              {tab === 'ingredientes' ? ings.map((i) => {
                const v = draft[i.id];
                const changed = v != null && v >= 0 && v !== i.purchasePrice;
                const oldC = costPerBase(i)?.toNumber() ?? null;
                const newC = changed ? costPerBase({ ...i, purchasePrice: v! })?.toNumber() ?? null : null;
                return (
                  <tr key={i.id} className={changed ? 'bg-amber-50' : ''}>
                    <td><div className="font-bold text-lg">{i.name}</div><div className="text-sm text-brown-500">Atualizado em {fmtDate(i.updatedAt)}</div></td>
                    <td>{describePurchase(i)}</td>
                    <td className="num">{fmtBRL(i.purchasePrice)}</td>
                    <td className="min-w-[170px]"><NumberInput ariaLabel={`Novo valor de ${i.name}`} prefix="R$" value={v ?? null} placeholder={fmtBRL(i.purchasePrice).replace('R$', '').trim()} onChange={(x) => setDraft({ ...draft, [i.id]: x })} /></td>
                    <td className="num">
                      {changed ? <>{fmtBRLPrecise(newC, 6)}/{BASE_LABEL[baseUnitOf(i)]} <Variation from={oldC} to={newC ?? 0} /></> : <span className="text-brown-500">{fmtBRLPrecise(oldC, 6)}</span>}
                    </td>
                  </tr>
                );
              }) : resale.map((p) => {
                const v = draft[p.id];
                const changed = v != null && v >= 0 && v !== p.packagePrice;
                const oldC = resaleUnitCost(p)?.toNumber() ?? null;
                const newC = changed ? resaleUnitCost({ ...p, packagePrice: v! })?.toNumber() ?? null : null;
                return (
                  <tr key={p.id} className={changed ? 'bg-amber-50' : ''}>
                    <td><div className="font-bold text-lg">{p.name}</div><div className="text-sm text-brown-500">Atualizado em {fmtDate(p.updatedAt)}</div></td>
                    <td>{p.unitsPerPackage} un.</td>
                    <td className="num">{fmtBRL(p.packagePrice)}</td>
                    <td className="min-w-[170px]"><NumberInput ariaLabel={`Novo valor de ${p.name}`} prefix="R$" value={v ?? null} placeholder={fmtBRL(p.packagePrice).replace('R$', '').trim()} onChange={(x) => setDraft({ ...draft, [p.id]: x })} /></td>
                    <td className="num">{changed ? <>{fmtBRL(newC)} <Variation from={oldC} to={newC ?? 0} /></> : <span className="text-brown-500">{fmtBRL(oldC)}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
