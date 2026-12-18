import { useRef, useState } from 'react';
import { fmtMult, fmtPct } from '../lib/calc';
import { deleteCategory, saveCategory, uid } from '../lib/ops';
import type { Category, Database } from '../lib/types';
import { useStore } from '../store/Store';
import { NumberInput, PageHeader, useConfirm } from '../components/ui';
import { CloudSection } from '../components/CloudSection';

export default function Settings() {
  const { db, run, toast, saveSettings, resetTo, importDb } = useStore();
  const { confirm, dialog } = useConfirm();
  const [unlocked, setUnlocked] = useState(!db.settings.adminPin);
  const [pinTry, setPinTry] = useState('');
  const [draft, setDraft] = useState<Record<string, { name: string; multiplier: number | null }>>({});
  const [newCat, setNewCat] = useState<{ name: string; multiplier: number | null }>({ name: '', multiplier: null });
  const [pin, setPin] = useState(db.settings.adminPin);
  const fileRef = useRef<HTMLInputElement>(null);

  const cats = [...db.categories].sort((a, b) => a.position - b.position);
  const usage = (id: string) => db.resaleProducts.filter((p) => p.categoryId === id).length + db.recipes.filter((r) => r.categoryId === id).length;

  async function save(c: Category) {
    const d = draft[c.id];
    if (!d) return;
    try {
      await run((x) => saveCategory(x, { ...c, name: d.name.trim(), multiplier: d.multiplier ?? 0 }));
      setDraft(({ [c.id]: _, ...rest }) => rest);
      toast(`Categoria ${d.name} salva. Preços de ${usage(c.id)} produto(s) atualizados.`);
    } catch (e) {
      toast((e as Error).message, 'erro');
    }
  }

  async function add() {
    try {
      await run((x) => saveCategory(x, { id: uid(), name: newCat.name.trim(), multiplier: newCat.multiplier ?? 0, position: cats.length, updatedAt: '' }));
      setNewCat({ name: '', multiplier: null });
      toast('Categoria criada.');
    } catch (e) {
      toast((e as Error).message, 'erro');
    }
  }

  async function remove(c: Category) {
    if (!(await confirm('Excluir categoria', <>Excluir a categoria <strong>{c.name}</strong>?</>))) return;
    try {
      await run((x) => deleteCategory(x, c.id));
      toast('Categoria excluída.');
    } catch (e) {
      toast((e as Error).message, 'erro');
    }
  }

  function exportBackup() {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `backup-padaria-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  }

  async function importBackup(file: File) {
    try {
      const data = JSON.parse(await file.text()) as Database;
      if (!Array.isArray(data.categories) || !Array.isArray(data.ingredients)) throw new Error('Arquivo inválido.');
      if (!(await confirm('Restaurar backup', 'Todos os dados atuais serão substituídos pelos do arquivo. Continuar?', 'Sim, restaurar'))) return;
      await importDb({ ...data, settings: data.settings ?? { adminPin: '' } });
      toast('Backup restaurado.');
    } catch (e) {
      toast(`Não foi possível restaurar: ${(e as Error).message}`, 'erro');
    }
  }

  if (!unlocked) {
    return (
      <div>
        <PageHeader icon="⚙️" title="Configurações" subtitle="Área do administrador." />
        <form className="card max-w-md space-y-4" onSubmit={(e) => {
          e.preventDefault();
          if (pinTry === db.settings.adminPin) setUnlocked(true);
          else toast('PIN incorreto.', 'erro');
        }}>
          <label className="label" htmlFor="pin">🔒 Digite o PIN do administrador</label>
          <input id="pin" className="input text-2xl tracking-widest" type="password" inputMode="numeric" value={pinTry} onChange={(e) => setPinTry(e.target.value)} autoFocus />
          <button className="btn-primary w-full">Entrar</button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader icon="⚙️" title="Configurações"
        subtitle="Multiplicadores de preço, onde guardar os dados e cópias de segurança." />

      <section className="card">
        <h2 className="text-xl font-extrabold text-brown-800">🏷️ Categorias e multiplicadores</h2>
        <p className="text-brown-600 mb-4">Ao alterar um multiplicador, todos os produtos da categoria são recalculados na hora.</p>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Categoria</th><th>Multiplicador</th><th className="num">Acréscimo</th><th className="num">Produtos</th><th className="text-right">Ações</th></tr></thead>
            <tbody>
              {cats.map((c) => {
                const d = draft[c.id] ?? { name: c.name, multiplier: c.multiplier };
                const dirty = !!draft[c.id] && (d.name !== c.name || d.multiplier !== c.multiplier);
                return (
                  <tr key={c.id} className={dirty ? 'bg-amber-50' : ''}>
                    <td className="min-w-[280px]"><input className="input" aria-label={`Nome da categoria ${c.name}`} value={d.name} onChange={(e) => setDraft({ ...draft, [c.id]: { ...d, name: e.target.value } })} /></td>
                    <td className="w-44"><NumberInput ariaLabel={`Multiplicador de ${c.name}`} prefix="×" value={d.multiplier} maxDigits={4} onChange={(v) => setDraft({ ...draft, [c.id]: { ...d, multiplier: v } })} /></td>
                    <td className="num">{d.multiplier ? fmtPct((d.multiplier - 1) * 100) : '—'}</td>
                    <td className="num">{usage(c.id)}</td>
                    <td className="text-right whitespace-nowrap">
                      <button className="btn-primary btn-sm" disabled={!dirty} onClick={() => save(c)}>💾 Salvar</button>{' '}
                      <button className="btn-secondary btn-sm text-red-700" onClick={() => remove(c)} aria-label={`Excluir ${c.name}`}>🗑️</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-5 grid sm:grid-cols-[1fr_180px_auto] gap-3 items-end">
          <div><label className="label" htmlFor="nc">Nova categoria</label><input id="nc" className="input" value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} placeholder="Ex.: Salgados" /></div>
          <div><label className="label" htmlFor="nm">Multiplicador</label><NumberInput id="nm" prefix="×" value={newCat.multiplier} onChange={(v) => setNewCat({ ...newCat, multiplier: v })} /></div>
          <button className="btn-brown" onClick={add}>＋ Adicionar</button>
        </div>
        <p className="hint mt-3">Exemplo: multiplicador {fmtMult(3.33)} = preço de venda é 3,33 vezes o custo (acréscimo de 233%).</p>
      </section>

      <CloudSection />

      <section className="card space-y-3">
        <h2 className="text-xl font-extrabold text-brown-800">🔒 PIN do administrador</h2>
        <p className="text-brown-600">Se definido, será pedido para alterar os multiplicadores. Deixe em branco para não usar.</p>
        <div className="flex flex-wrap gap-3">
          <input className="input max-w-xs" type="password" inputMode="numeric" aria-label="Novo PIN" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Ex.: 1234" />
          <button className="btn-brown" onClick={async () => { await saveSettings({ ...db.settings, adminPin: pin.trim() }); toast(pin.trim() ? 'PIN salvo.' : 'PIN removido.'); }}>Salvar PIN</button>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="text-xl font-extrabold text-brown-800">💾 Dados</h2>
        <p className="text-brown-600">Faça cópias de segurança periodicamente, ou para levar os dados a outro aparelho.</p>
        <div className="flex flex-wrap gap-3">
          <button className="btn-secondary" onClick={exportBackup}>⬇️ Baixar backup</button>
          <button className="btn-secondary" onClick={() => fileRef.current?.click()}>⬆️ Restaurar backup</button>
          <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={(e) => e.target.files?.[0] && importBackup(e.target.files[0])} />
          <button className="btn-secondary" onClick={async () => {
            if (await confirm('Recarregar exemplos', 'Todos os dados atuais serão APAGADOS e substituídos pelos exemplos. Continuar?', 'Sim, substituir')) { await resetTo('exemplos'); toast('Exemplos carregados.'); }
          }}>🧪 Recarregar exemplos</button>
          <button className="btn-danger" onClick={async () => {
            if (await confirm('Apagar tudo', 'Todos os produtos, ingredientes, receitas e históricos serão APAGADOS. As categorias padrão serão mantidas. Continuar?', 'Sim, apagar tudo')) { await resetTo('vazio'); toast('Dados apagados.'); }
          }}>Apagar todos os dados</button>
        </div>
      </section>
      {dialog}
    </div>
  );
}
