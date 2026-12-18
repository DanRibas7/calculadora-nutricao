import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtBRL, fmtBRLPrecise, fmtDate } from '../lib/calc';
import { useStore } from '../store/Store';
import { Empty, PageHeader, SearchBox, Variation, normalize } from '../components/ui';

export default function History() {
  const { db } = useStore();
  const [tab, setTab] = useState<'produtos' | 'ingredientes'>('produtos');
  const [q, setQ] = useState('');
  const n = normalize(q);

  const products = useMemo(() => db.costHistory.filter((h) => !n || normalize(h.productName).includes(n)).sort((a, b) => b.date.localeCompare(a.date)), [db.costHistory, n]);
  const ings = useMemo(() => db.ingredientPriceHistory
    .map((h) => ({ h, ing: db.ingredients.find((i) => i.id === h.ingredientId) }))
    .filter(({ ing }) => ing && (!n || normalize(ing.name).includes(n)))
    .sort((a, b) => b.h.date.localeCompare(a.h.date)), [db, n]);

  return (
    <div>
      <PageHeader icon="📈" title="Histórico de alterações" subtitle="Consulte quanto custava cada ingrediente e como os custos e preços dos produtos mudaram." />
      <div className="card">
        <div className="flex flex-wrap gap-3 mb-4">
          <div className="flex rounded-2xl bg-cream-100 p-1" role="tablist">
            <button role="tab" aria-selected={tab === 'produtos'} onClick={() => setTab('produtos')} className={`px-5 py-2.5 rounded-xl text-lg font-bold ${tab === 'produtos' ? 'bg-white shadow' : 'text-brown-600'}`}>📦 Custos dos produtos</button>
            <button role="tab" aria-selected={tab === 'ingredientes'} onClick={() => setTab('ingredientes')} className={`px-5 py-2.5 rounded-xl text-lg font-bold ${tab === 'ingredientes' ? 'bg-white shadow' : 'text-brown-600'}`}>🧂 Preços dos ingredientes</button>
          </div>
          <SearchBox value={q} onChange={setQ} placeholder="Pesquisar…" />
        </div>
        {tab === 'produtos' ? (
          products.length === 0 ? <Empty>Nenhuma alteração de custo registrada.</Empty> : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Data</th><th>Produto</th><th>Motivo</th><th className="num">Custo unitário</th><th className="num">Preço de venda</th><th>Variação</th></tr></thead>
                <tbody>
                  {products.map((h) => {
                    const exists = h.productKind === 'receita' ? db.recipes.some((r) => r.id === h.productId) : db.resaleProducts.some((p) => p.id === h.productId);
                    return (
                      <tr key={h.id}>
                        <td className="whitespace-nowrap">{fmtDate(h.date, true)}</td>
                        <td className="font-bold">
                          {exists ? <Link className="hover:underline" to={h.productKind === 'receita' ? `/receitas/${h.productId}` : `/revenda?editar=${h.productId}`}>{h.productName}</Link> : <>{h.productName} <span className="text-sm text-brown-500">(excluído)</span></>}
                        </td>
                        <td className="min-w-[200px]">{h.reason}</td>
                        <td className="num">{fmtBRL(h.oldUnitCost)} → <strong>{fmtBRL(h.newUnitCost)}</strong></td>
                        <td className="num">{fmtBRL(h.oldSalePrice)} → <strong>{fmtBRL(h.newSalePrice)}</strong></td>
                        <td><Variation from={h.oldUnitCost} to={h.newUnitCost} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : ings.length === 0 ? <Empty>Sem histórico.</Empty> : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Data</th><th>Ingrediente</th><th>Compra</th><th className="num">Valor pago</th><th className="num">Custo por g/ml/un</th><th>Variação</th></tr></thead>
              <tbody>
                {ings.map(({ h, ing }) => (
                  <tr key={h.id}>
                    <td className="whitespace-nowrap">{fmtDate(h.date, true)}</td>
                    <td className="font-bold">{ing!.name}</td>
                    <td>{h.purchaseDesc}</td>
                    <td className="num">{h.oldPrice != null && <>{fmtBRL(h.oldPrice)} → </>}<strong>{fmtBRL(h.newPrice)}</strong></td>
                    <td className="num">{fmtBRLPrecise(h.newCostPerBase, 6)}</td>
                    <td>{h.oldCostPerBase == null ? <span className="badge bg-cream-200">cadastro</span> : <Variation from={h.oldCostPerBase} to={h.newCostPerBase} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
