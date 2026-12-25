import { Plus, Trash2, Users } from 'lucide-react';
import { formatCurrency, getSplitBreakdown } from '../lib/legalUtils';
import { SCHEMA_LIMITS, type Colleague, type InstallmentSplit } from '../types/legal';

interface SplitEditorProps {
  amount: number;
  isSplit: boolean;
  splits: InstallmentSplit[];
  colleagues: Colleague[];
  onChange: (nextIsSplit: boolean, nextSplits: InstallmentSplit[]) => void;
  onOpenColleaguesModal: () => void;
  checkboxLabel?: string;
}

export function SplitEditor({
  amount,
  isSplit,
  splits,
  colleagues,
  onChange,
  onOpenColleaguesModal,
  checkboxLabel = 'Pagamento rateado com colega(s)',
}: SplitEditorProps) {
  const breakdown = getSplitBreakdown(amount, isSplit ? splits : []);
  const rawTotalPct = splits.reduce((sum, s) => sum + (Number.isFinite(s.percentage) ? s.percentage : 0), 0);
  const exceedsLimit = isSplit && rawTotalPct > 100;

  function handleToggle(checked: boolean) {
    if (!checked) {
      onChange(false, []);
      return;
    }
    if (splits.length === 0 && colleagues.length > 0) {
      const first = colleagues[0];
      onChange(true, [
        {
          colleagueId: first.id,
          name: first.name,
          oabNumber: first.oabNumber,
          percentage: 50,
        },
      ]);
      return;
    }
    onChange(true, splits);
  }

  function handleAddColleagueRow() {
    if (splits.length >= SCHEMA_LIMITS.MAX_SPLITS || colleagues.length === 0) return;
    const usedIds = new Set(splits.map((s) => s.colleagueId));
    const pick = colleagues.find((c) => !usedIds.has(c.id)) ?? colleagues[0];
    const remaining = Math.max(0, Math.round(100 - rawTotalPct));
    onChange(true, [
      ...splits,
      {
        colleagueId: pick.id,
        name: pick.name,
        oabNumber: pick.oabNumber,
        percentage: remaining > 0 ? Math.min(50, remaining) : 0,
      },
    ]);
  }

  function handleSelectColleague(index: number, colleagueId: string) {
    const col = colleagues.find((c) => c.id === colleagueId);
    if (!col) return;
    const next = splits.map((s, i) =>
      i === index
        ? { ...s, colleagueId: col.id, name: col.name, oabNumber: col.oabNumber }
        : s,
    );
    onChange(true, next);
  }

  function handlePercentageChange(index: number, raw: string) {
    const parsed = Number(raw.replace(',', '.'));
    const safe = Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 0;
    const next = splits.map((s, i) => (i === index ? { ...s, percentage: safe } : s));
    onChange(true, next);
  }

  function handleRemoveRow(index: number) {
    const next = splits.filter((_, i) => i !== index);
    onChange(next.length > 0, next);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-800 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isSplit}
            onChange={(e) => handleToggle(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
          />
          {checkboxLabel}
        </label>

        <button
          type="button"
          onClick={onOpenColleaguesModal}
          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Users className="w-3.5 h-3.5" />
          Gerenciar colegas
        </button>
      </div>

      {isSplit && (
        <div className="space-y-2.5 p-3 rounded-xl bg-slate-50/80 border border-slate-200">
          {colleagues.length === 0 ? (
            <div className="text-xs text-slate-600 space-y-2">
              <p>Nenhum colega cadastrado ainda para rateio.</p>
              <button
                type="button"
                onClick={onOpenColleaguesModal}
                className="btn-soft-3d min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Cadastrar primeiro colega
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                {splits.map((row, idx) => {
                  const rowValue = Number(((amount * (row.percentage || 0)) / 100).toFixed(2));
                  return (
                    <div
                      key={`${row.colleagueId}-${idx}`}
                      className="grid grid-cols-12 gap-2 items-center"
                    >
                      <select
                        value={row.colleagueId}
                        onChange={(e) => handleSelectColleague(idx, e.target.value)}
                        aria-label="Selecionar colega"
                        className="col-span-7 sm:col-span-6 min-h-[38px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      >
                        {colleagues.map((col) => (
                          <option key={col.id} value={col.id}>
                            {col.name}
                            {col.oabNumber ? ` (${col.oabNumber})` : ''}
                          </option>
                        ))}
                      </select>

                      <div className="col-span-4 sm:col-span-3 relative">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={row.percentage}
                          onChange={(e) => handlePercentageChange(idx, e.target.value)}
                          aria-label="Porcentagem do colega"
                          className="w-full min-h-[38px] pl-2.5 pr-6 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                        />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-500 pointer-events-none">
                          %
                        </span>
                      </div>

                      <div className="hidden sm:block sm:col-span-2 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {formatCurrency(rowValue)}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveRow(idx)}
                        aria-label="Remover colega do rateio"
                        className="col-span-1 min-h-[34px] flex items-center justify-center text-slate-400 hover:text-red-700 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      <div className="col-span-12 sm:hidden text-[11px] font-mono text-slate-600 tabular-nums -mt-1">
                        Valor: {formatCurrency(rowValue)}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={handleAddColleagueRow}
                  disabled={splits.length >= SCHEMA_LIMITS.MAX_SPLITS}
                  className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar outro colega
                </button>

                <span className="font-mono tabular-nums text-slate-700">
                  Sua parte: <strong>{breakdown.lawyerPct}%</strong> ({formatCurrency(breakdown.lawyerAmount)})
                </span>
              </div>

              {exceedsLimit && (
                <p className="text-[11px] font-medium text-red-700">
                  A soma das porcentagens ultrapassou 100% ({rawTotalPct}%). Ajuste os valores.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
