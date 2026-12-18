import { Link } from 'react-router-dom';
import { BASE_LABEL, baseUnitOf, fmtBRL, fmtBRLPrecise, fmtDate, fmtPct } from '../lib/calc';
import { priceIncreaseAlerts, productsWithCostIncrease, recentIngredientChanges, totalRecipesCost } from '../lib/derived';
import { useStore } from '../store/Store';
import { Empty, Variation } from '../components/ui';

export default function Dashboard() {
  const { db } = useStore();
  const alerts = priceIncreaseAlerts(db, 30);
  const increased = productsWithCostIncrease(db, 30);
  const recent = recentIngredientChanges(db, 30);

  const kpis = [
    { label: 'Produtos cadastrados', value: db.resaleProducts.length + db.recipes.length, icon: '📦', to: '/precos' },
    { label: 'Ingredientes', value: db.ingredients.length, icon: '🧂', to: '/ingredientes' },
    { label: 'Receitas', value: db.recipes.length, icon: '🎂', to: '/receitas' },
    { label: 'Produtos de revenda', value: db.resaleProducts.length, icon: '🛒', to: '/revenda' },
    { label: 'Custo total das receitas', value: fmtBRL(totalRecipesCost(db)), icon: '💰', to: '/receitas', hint: '1 fornada de cada' },
    { label: 'Produtos com aumento de custo', value: increased.length, icon: '📈', to: '/historico', hint: 'últimos 30 dias', warn: increased.length > 0 },
  ];

  const shortcuts = [
    { to: '/revenda?novo=1', icon: '🛒', label: 'Cadastrar produto para revenda' },
    { to: '/ingredientes?novo=1', icon: '🧂', label: 'Cadastrar ingrediente' },
    { to: '/receitas/nova', icon: '🎂', label: 'Criar nova receita' },
    { to: '/precos', icon: '🏷️', label: 'Consultar preços de venda' },
    { to: '/atualizar', icon: '💲', label: 'Atualizar valores de compra' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-brown-800">Bom dia! 👋</h1>
        <p className="text-lg text-brown-600 mt-1">Resumo da padaria em {new Date().toLocaleDateString('pt-BR', { dateStyle: 'full' })}.</p>
      </div>

      {alerts.length > 0 && (
        <section className="rounded-3xl border-2 border-amber-300 bg-amber-50 p-5" aria-label="Alertas de aumento de preço">
          <h2 className="text-xl font-extrabold text-amber-900 flex items-center gap-2">⚠️ Ingredientes com aumento de preço</h2>
          <ul className="mt-3 space-y-2">
            {alerts.map(({ h, ingredient, pct, affected }) => (
              <li key={h.id} className="text-lg text-amber-950">
                <strong>{ingredient.name}</strong> subiu <strong>{fmtPct(pct)}</strong> em {fmtDate(h.date)}
                {affected > 0 && <> — {affected} receita(s) recalculada(s) automaticamente</>}.
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Indicadores" className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
        {kpis.map((k) => (
          <Link key={k.label} to={k.to} className={`card hover:border-brown-400 transition-colors ${k.warn ? 'border-red-200 bg-red-50' : ''}`}>
            <div className="text-3xl" aria-hidden>{k.icon}</div>
            <div className={`text-3xl sm:text-4xl font-extrabold mt-2 tabular-nums ${k.warn ? 'text-red-700' : 'text-brown-800'}`}>{k.value}</div>
            <div className="text-base sm:text-lg font-bold text-brown-600 mt-1">{k.label}</div>
            {k.hint && <div className="text-sm text-brown-500">{k.hint}</div>}
          </Link>
        ))}
      </section>

      <section aria-label="Atalhos">
        <h2 className="text-2xl font-extrabold text-brown-800 mb-3">O que você quer fazer?</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
          {shortcuts.map((s) => (
            <Link key={s.to} to={s.to} className="flex xl:flex-col items-center xl:items-start gap-4 xl:gap-2 rounded-3xl bg-leaf-600 hover:bg-leaf-700 text-white p-5 min-h-[84px] font-bold text-lg transition-colors">
              <span className="text-3xl" aria-hidden>{s.icon}</span>
              {s.label}
            </Link>
          ))}
        </div>
      </section>

      <div className="grid lg:grid-cols-2 gap-6">
        <section className="card">
          <h2 className="text-2xl font-extrabold text-brown-800">📈 Produtos com aumento de custo</h2>
          <p className="text-brown-500 mb-3">Últimos 30 dias</p>
          {increased.length === 0 ? <Empty>Nenhum aumento recente. 🎉</Empty> : (
            <ul className="divide-y divide-cream-200">
              {increased.map((p) => (
                <li key={p.productId} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <Link to={p.kind === 'receita' ? `/receitas/${p.productId}` : `/revenda?editar=${p.productId}`} className="text-lg font-bold text-brown-800 hover:underline">
                    {p.name}
                  </Link>
                  <span className="text-lg tabular-nums">
                    {fmtBRL(p.from)} → <strong>{fmtBRL(p.to)}</strong> <Variation from={p.from} to={p.to} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h2 className="text-2xl font-extrabold text-brown-800">🧂 Preços atualizados recentemente</h2>
          <p className="text-brown-500 mb-3">Ingredientes com novo valor de compra nos últimos 30 dias</p>
          {recent.length === 0 ? <Empty>Nenhuma atualização recente.</Empty> : (
            <ul className="divide-y divide-cream-200">
              {recent.slice(0, 8).map(({ h, ingredient }) => (
                <li key={h.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-lg font-bold text-brown-800">{ingredient!.name}</div>
                    <div className="text-brown-500">{fmtDate(h.date)} · {h.purchaseDesc}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg tabular-nums">{fmtBRL(h.oldPrice)} → <strong>{fmtBRL(h.newPrice)}</strong></div>
                    <div className="text-sm text-brown-500 tabular-nums">
                      {fmtBRLPrecise(h.newCostPerBase)} por {BASE_LABEL[baseUnitOf(ingredient!)]} <Variation from={h.oldCostPerBase} to={h.newCostPerBase} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
