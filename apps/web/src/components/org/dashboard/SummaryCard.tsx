'use client';

/**
 * One figure on the dashboard: a label, a number (or "Not available"), and
 * one line saying where the figure comes from. The card list and its order
 * live in `summaryCards.ts`; this file is only how one of them renders.
 */

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';

const formatNumber = (n: number) => n.toLocaleString('en-IN');

export default function SummaryCard({
  label,
  value,
  help,
  unavailable,
}: {
  label: string;
  value?: number | string;
  help?: string;
  unavailable?: boolean;
}) {
  return (
    <div className={`${card} p-5`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      {unavailable ? (
        <p className="mt-2 text-sm font-semibold text-slate-500">Not available</p>
      ) : (
        <p className="font-heading mt-2 text-3xl font-extrabold text-slate-900">
          {typeof value === 'number' ? formatNumber(value) : value}
        </p>
      )}
      {help ? <p className="mt-1 text-xs text-slate-600">{help}</p> : null}
    </div>
  );
}
