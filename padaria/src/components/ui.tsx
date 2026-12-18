import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { fmtBRL, fmtBRLPrecise, fmtMult, fmtPct, parseBR, toInput } from '../lib/calc';
import type { PriceBreakdown } from '../lib/calc';

// ------------------------------------------------------------------ campos

export function Field({ label, hint, children, className = '' }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}</label>
      {children(id)}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

/** Campo numérico no padrão brasileiro: aceita "1.234,56", "0,5" ou "0.5". */
export function NumberInput({
  id, value, onChange, prefix, suffix, placeholder, maxDigits = 6, ariaLabel, className = '',
}: {
  id?: string; value: number | null; onChange: (v: number | null) => void; prefix?: string; suffix?: string;
  placeholder?: string; maxDigits?: number; ariaLabel?: string; className?: string;
}) {
  const [text, setText] = useState(toInput(value, maxDigits));
  useEffect(() => {
    if (parseBR(text) !== value) setText(toInput(value, maxDigits));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const invalid = text.trim() !== '' && parseBR(text) == null;
  return (
    <div className={`relative flex items-center ${className}`}>
      {prefix && <span className="absolute left-4 text-lg text-brown-500 pointer-events-none">{prefix}</span>}
      <input
        id={id}
        aria-label={ariaLabel}
        inputMode="decimal"
        autoComplete="off"
        className={`input ${prefix ? 'pl-12' : ''} ${suffix ? 'pr-14' : ''} ${invalid ? 'border-red-500' : ''}`}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseBR(e.target.value));
        }}
        onFocus={(e) => e.target.select()}
      />
      {suffix && <span className="absolute right-4 text-base text-brown-500 pointer-events-none">{suffix}</span>}
    </div>
  );
}

// ------------------------------------------------------------------ layout

export function PageHeader({ title, subtitle, actions, icon }: { title: string; subtitle?: string; actions?: ReactNode; icon?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6 print:hidden">
      <div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-brown-800 flex items-center gap-3">
          {icon && <span aria-hidden>{icon}</span>}{title}
        </h1>
        {subtitle && <p className="text-lg text-brown-600 mt-1 max-w-3xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="text-center text-lg text-brown-500 py-10 px-4">{children}</div>;
}

// ------------------------------------------------------------------ modal / confirmação

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLElement>('input,select,button')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-40 bg-brown-900/50 text-brown-900 text-left font-normal flex items-start sm:items-center justify-center p-0 sm:p-6 overflow-y-auto" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className={`bg-cream-50 w-full ${wide ? 'sm:max-w-5xl' : 'sm:max-w-2xl'} min-h-screen sm:min-h-0 sm:rounded-3xl shadow-2xl`}>
        <div className="flex items-center justify-between gap-4 px-5 sm:px-7 py-4 border-b border-cream-200 sticky top-0 bg-cream-50 sm:rounded-t-3xl z-10">
          <h2 className="text-2xl font-extrabold text-brown-800">{title}</h2>
          <button className="btn-secondary btn-sm" onClick={onClose} aria-label="Fechar">✕ Fechar</button>
        </div>
        <div className="p-5 sm:p-7">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function useConfirm() {
  const [state, setState] = useState<{ title: string; message: ReactNode; confirmLabel: string; resolve: (ok: boolean) => void } | null>(null);
  const confirm = (title: string, message: ReactNode, confirmLabel = 'Sim, excluir') =>
    new Promise<boolean>((resolve) => setState({ title, message, confirmLabel, resolve }));
  const close = (ok: boolean) => {
    state?.resolve(ok);
    setState(null);
  };
  const dialog = state && (
    <Modal title={state.title} onClose={() => close(false)}>
      <div className="text-lg">{state.message}</div>
      <div className="flex flex-wrap gap-3 mt-6 justify-end">
        <button className="btn-secondary" onClick={() => close(false)}>Cancelar</button>
        <button className="btn-danger" onClick={() => close(true)}>{state.confirmLabel}</button>
      </div>
    </Modal>
  );
  return { confirm, dialog };
}

// ------------------------------------------------------------------ resultado de preço

export function PriceResult({ pricing, costLabel, extra, explanation }: {
  pricing: PriceBreakdown | null; costLabel: string; extra?: ReactNode; explanation?: ReactNode;
}) {
  if (!pricing) {
    return (
      <div className="rounded-3xl border-2 border-dashed border-cream-300 bg-cream-50 p-6 text-lg text-brown-500 text-center">
        Preencha os valores para ver o preço sugerido.
      </div>
    );
  }
  return (
    <div className="rounded-3xl bg-gradient-to-br from-leaf-50 to-white border-2 border-leaf-100 p-5 sm:p-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        {extra}
        <Stat label={costLabel} value={fmtBRL(pricing.unitCost)} />
        <Stat label="Multiplicador" value={`× ${fmtMult(pricing.multiplier)}`} />
        <Stat label="Acréscimo sobre o custo" value={fmtPct(pricing.markupPct)} />
        <Stat label="Diferença (preço − custo)" value={fmtBRL(pricing.margin)} />
      </div>
      <div className="mt-4 rounded-2xl bg-leaf-700 text-white p-5 text-center">
        <div className="text-lg font-semibold opacity-90">Preço de venda sugerido</div>
        <div className="text-5xl font-extrabold tracking-tight mt-1" data-testid="sale-price">{fmtBRL(pricing.salePrice)}</div>
        <div className="mt-1 opacity-90">{fmtBRLPrecise(pricing.unitCost, 4)} × {fmtMult(pricing.multiplier)}</div>
      </div>
      {explanation && <p className="mt-4 text-lg text-brown-700 leading-relaxed">{explanation}</p>}
    </div>
  );
}

export function Stat({ label, value, tone = 'default' }: { label: string; value: ReactNode; tone?: 'default' | 'up' | 'down' }) {
  const color = tone === 'up' ? 'text-red-700' : tone === 'down' ? 'text-leaf-700' : 'text-brown-900';
  return (
    <div className="rounded-2xl bg-white border border-cream-200 p-3 sm:p-4">
      <div className="text-sm sm:text-base text-brown-600 font-semibold">{label}</div>
      <div className={`text-xl sm:text-2xl font-extrabold mt-0.5 tabular-nums ${color}`}>{value}</div>
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative flex-1 min-w-[220px]">
      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xl" aria-hidden>🔎</span>
      <input className="input pl-12" type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function normalize(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function Variation({ from, to }: { from: number | null; to: number }) {
  if (from == null || from === 0) return null;
  const pct = ((to - from) / from) * 100;
  if (Math.abs(pct) < 0.005) return <span className="badge bg-cream-200 text-brown-700">sem variação</span>;
  return pct > 0
    ? <span className="badge bg-red-100 text-red-800">▲ {fmtPct(pct)}</span>
    : <span className="badge bg-leaf-100 text-leaf-700">▼ {fmtPct(Math.abs(pct))}</span>;
}
