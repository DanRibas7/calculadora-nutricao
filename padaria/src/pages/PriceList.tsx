import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtBRL, fmtMult, round } from '../lib/calc';
import { allProducts, type ProductRow } from '../lib/derived';
import { useStore } from '../store/Store';
import { Empty, PageHeader, SearchBox, normalize } from '../components/ui';

type Sort = 'nome' | 'custo-asc' | 'custo-desc' | 'preco-asc' | 'preco-desc';

const SORTS: Record<Sort, { label: string; fn: (a: ProductRow, b: ProductRow) => number }> = {
  nome: { label: 'Nome (A–Z)', fn: (a, b) => a.name.localeCompare(b.name, 'pt-BR') },
  'custo-asc': { label: 'Menor custo', fn: (a, b) => (a.unitCost ?? Infinity) - (b.unitCost ?? Infinity) },
  'custo-desc': { label: 'Maior custo', fn: (a, b) => (b.unitCost ?? -Infinity) - (a.unitCost ?? -Infinity) },
  'preco-asc': { label: 'Menor preço de venda', fn: (a, b) => (a.salePrice ?? Infinity) - (b.salePrice ?? Infinity) },
  'preco-desc': { label: 'Maior preço de venda', fn: (a, b) => (b.salePrice ?? -Infinity) - (a.salePrice ?? -Infinity) },
};

/** CSV no padrão brasileiro (separador ";", vírgula decimal) — abre direto no Excel. */
export function toCSV(rows: ProductRow[]): string {
  const num = (v: number | null, d = 2) => (v == null ? '' : round(v, d).toFixed(d).replace('.', ','));
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const header = ['Produto', 'Tipo', 'Categoria', 'Custo unitário (R$)', 'Multiplicador', 'Preço de venda (R$)', 'Lucro bruto (R$)'];
  const lines = rows.map((r) => [
    esc(r.name), r.kind === 'revenda' ? 'Revenda' : 'Produção própria', esc(r.categoryName), num(r.unitCost), num(r.multiplier),
    num(r.salePrice), num(r.salePrice != null && r.unitCost != null ? round(r.salePrice, 2) - round(r.unitCost, 2) : null),
  ].join(';'));
  return [header.join(';'), ...lines].join('\r\n');
}

function download(name: string, content: string, type: string) {
  const blob = new Blob(['\uFEFF' + content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function PriceList() {
  const { db } = useStore();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState<Sort>('nome');

  const rows = useMemo(() => {
    const n = normalize(q);
    return allProducts(db)
      .filter((r) => (!n || normalize(r.name).includes(n)) && (!cat || r.categoryId === cat) && (!kind || r.kind === kind))
      .sort(SORTS[sort].fn);
  }, [db, q, cat, kind, sort]);

  const cats = [...db.categories].sort((a, b) => a.position - b.position);
  const stamp = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader
        icon="🏷️"
        title="Lista geral de preços"
        subtitle="Todos os produtos da padaria — revenda e produção própria — com preços sempre atualizados."
        actions={<>
          <button className="btn-secondary" onClick={() => window.print()}>🖨️ Imprimir</button>
          <button className="btn-primary" onClick={() => download(`precos-padaria-${stamp}.csv`, toCSV(rows), 'text/csv;charset=utf-8')}>
            ⬇️ Exportar para Excel (CSV)
          </button>
        </>}
      />
      <h1 className="hidden print:block text-2xl font-extrabold mb-3">Lista de preços — {new Date().toLocaleDateString('pt-BR')}</h1>
      <div className="card">
        <div className="grid gap-3 md:grid-cols-3 mb-4 print:hidden">
          <div className="md:col-span-3 flex"><SearchBox value={q} onChange={setQ} placeholder="Pesquisar pelo nome do produto…" /></div>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo de produto">
            <option value="">Todos os tipos</option>
            <option value="revenda">🛒 Revenda</option>
            <option value="receita">🎂 Produção própria</option>
          </select>
          <select className="input" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria">
            <option value="">Todas as categorias</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Ordenar por">
            {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>Ordenar: {v.label}</option>)}
          </select>
        </div>
        <p className="text-brown-500 mb-3 print:hidden">{rows.length} produto(s)</p>
        {rows.length === 0 ? <Empty>Nenhum produto encontrado.</Empty> : (
          <div className="table-wrap">
            <table className="tbl" data-testid="price-table">
              <thead>
                <tr><th>Produto</th><th>Tipo</th><th>Categoria</th><th className="num">Custo unitário</th><th className="num">Multiplicador</th><th className="num">Preço de venda</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={r.kind === 'receita' ? `/receitas/${r.id}` : `/revenda?editar=${r.id}`} className="font-bold text-lg text-brown-800 hover:underline">{r.name}</Link>
                    </td>
                    <td>{r.kind === 'revenda'
                      ? <span className="badge bg-cream-200 text-brown-800">Revenda</span>
                      : <span className="badge bg-leaf-100 text-leaf-700">Produção</span>}</td>
                    <td>{r.categoryName}</td>
                    <td className="num">{fmtBRL(r.unitCost)}</td>
                    <td className="num">{fmtMult(r.multiplier)}</td>
                    <td className="num font-extrabold text-leaf-700 text-xl">{fmtBRL(r.salePrice)}</td>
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
