import { useMemo, useState } from 'react';
import { BellRing, CheckCircle2, ExternalLink, Printer, RotateCcw } from 'lucide-react';
import {
  classifyAlert,
  formatCurrency,
  formatDateBr,
  getAlertMeta,
  getSplitBreakdown,
  safeExternalUrl,
} from '../lib/legalUtils';
import type { Installment, LegalCase } from '../types/legal';

type AlertTab = 'atencao' | 'vencidas' | 'proximas' | 'abertas' | 'pagas';

interface AlertsViewProps {
  cases: LegalCase[];
  installments: Installment[];
  alertDaysAhead: number;
  onSelectCase: (legalCase: LegalCase) => void;
  onTogglePaid: (inst: Installment, nextPaid: boolean) => void;
}

export function AlertsView({
  cases,
  installments,
  alertDaysAhead,
  onSelectCase,
  onTogglePaid,
}: AlertsViewProps) {
  const [tab, setTab] = useState<AlertTab>('atencao');
  const [search, setSearch] = useState('');

  const caseById = useMemo(() => {
    const map = new Map<string, LegalCase>();
    cases.forEach((c) => map.set(c.id, c));
    return map;
  }, [cases]);

  const counts = useMemo(() => {
    let vencidas = 0;
    let proximas = 0;
    let abertas = 0;
    let pagas = 0;
    for (const inst of installments) {
      const level = classifyAlert(inst, alertDaysAhead);
      if (level === 'paga') pagas++;
      else {
        abertas++;
        if (level === 'vencida') vencidas++;
        if (level === 'hoje' || level === 'proxima') proximas++;
      }
    }
    return {
      atencao: vencidas + proximas,
      vencidas,
      proximas,
      abertas,
      pagas,
    };
  }, [installments, alertDaysAhead]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return installments
      .filter((inst) => {
        const level = classifyAlert(inst, alertDaysAhead);
        if (tab === 'atencao' && !(level === 'vencida' || level === 'hoje' || level === 'proxima')) {
          return false;
        }
        if (tab === 'vencidas' && level !== 'vencida') return false;
        if (tab === 'proximas' && !(level === 'hoje' || level === 'proxima')) return false;
        if (tab === 'abertas' && level === 'paga') return false;
        if (tab === 'pagas' && level !== 'paga') return false;
        if (!term) return true;
        return (
          inst.clientName.toLowerCase().includes(term) ||
          inst.label.toLowerCase().includes(term) ||
          (inst.processNumber || '').toLowerCase().includes(term)
        );
      })
      .sort((a, b) =>
        tab === 'pagas'
          ? (b.paidAt || b.dueDate).localeCompare(a.paidAt || a.dueDate)
          : a.dueDate.localeCompare(b.dueDate),
      );
  }, [installments, alertDaysAhead, tab, search]);

  const filteredTotal = useMemo(
    () => filtered.reduce((sum, i) => sum + i.amount, 0),
    [filtered],
  );

  const tabs: Array<{ id: AlertTab; label: string; count: number }> = [
    { id: 'atencao', label: 'Atenção imediata', count: counts.atencao },
    { id: 'vencidas', label: 'Vencidas', count: counts.vencidas },
    { id: 'proximas', label: `Próx. ${alertDaysAhead}d`, count: counts.proximas },
    { id: 'abertas', label: 'Em aberto', count: counts.abertas },
    { id: 'pagas', label: 'Pagas', count: counts.pagas },
  ];

  return (
    <div className="space-y-4">
      <div className="print-only border-b border-slate-300 pb-3 mb-4">
        <h2 className="text-xl font-bold text-slate-900">JurisControle — Atenção Imediata</h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Gerado em {new Date().toLocaleDateString('pt-BR')} · Total na lista: {formatCurrency(filteredTotal)}
        </p>
      </div>

      {/* Segmented filter tabs + busca rápida */}
      <div className="space-y-3 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="overflow-x-auto -mx-1 px-1">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
              {tabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === item.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label} <span className="font-mono opacity-75 ml-1 tabular-nums">{item.count}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
            <p className="text-xs text-slate-600 tabular-nums">
              Total:{' '}
              <span className="font-mono font-semibold text-slate-900">
                {formatCurrency(filteredTotal)}
              </span>
            </p>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={filtered.length === 0}
              className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600" />
              Imprimir PDF
            </button>
          </div>
        </div>

        {installments.length > 0 && (
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar cliente, parcela ou número do processo..."
            aria-label="Filtrar alertas"
            className="w-full sm:max-w-md min-h-[42px] px-4 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
          />
        )}
      </div>

      {/* Lista de parcelas / alertas */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            {tab === 'pagas' ? (
              <BellRing className="w-7 h-7 text-slate-400 mx-auto" />
            ) : (
              <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
            )}
            <p className="text-sm font-medium text-slate-900">
              {tab === 'pagas'
                ? 'Nenhum pagamento registrado ainda.'
                : 'Nenhum vencimento pendente nesta faixa.'}
            </p>
            <p className="text-xs text-slate-500">
              Alertas são atualizados automaticamente conforme a data de vencimento de cada sinal e parcela.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((inst) => {
              const level = classifyAlert(inst, alertDaysAhead);
              const meta = getAlertMeta(level, inst.dueDate);
              const parent = caseById.get(inst.caseId);
              const link = parent ? safeExternalUrl(parent.processUrl) : null;

              return (
                <div
                  key={inst.id}
                  className={`p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    level === 'vencida' ? 'bg-red-50/30' : level === 'hoje' ? 'bg-amber-50/30' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <button
                        type="button"
                        onClick={() => parent && onSelectCase(parent)}
                        className="text-sm sm:text-base font-semibold text-slate-900 hover:text-blue-700 text-left cursor-pointer"
                      >
                        {inst.clientName}
                      </button>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-xs font-medium text-slate-600">{inst.label}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">
                        Venc.: {formatDateBr(inst.dueDate)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${meta.textClass}`}>
                        {meta.label} ({inst.paid && inst.paidAt ? `em ${formatDateBr(inst.paidAt)}` : meta.detail})
                      </span>
                      {link && (
                        <>
                          <span aria-hidden="true">·</span>
                          <a
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                          >
                            Abrir processo
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </>
                      )}
                    </div>

                    {inst.isSplit && inst.splits && inst.splits.length > 0 && (
                      <p className="text-[11px] text-slate-600 tabular-nums">
                        Rateado:{' '}
                        {inst.splits
                          .map((s) => `${s.name} ${s.percentage}%`)
                          .join(', ')}{' '}
                        · Sua parte:{' '}
                        <span className="font-mono font-medium text-slate-800">
                          {formatCurrency(getSplitBreakdown(inst.amount, inst.splits).lawyerAmount)}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <span className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(inst.amount)}
                    </span>

                    {inst.paid ? (
                      <button
                        type="button"
                        onClick={() => onTogglePaid(inst, false)}
                        className="btn-soft-3d min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer no-print"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reabrir
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onTogglePaid(inst, true)}
                        className="btn-emerald-3d min-h-[40px] px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer no-print"
                      >
                        Marcar paga
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
