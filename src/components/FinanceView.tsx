import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Plus,
  Printer,
  RotateCcw,
  Wallet,
} from 'lucide-react';
import {
  classifyAlert,
  formatCurrency,
  formatDateBr,
  getAlertMeta,
  getSplitBreakdown,
  safeExternalUrl,
} from '../lib/legalUtils';
import type { AppView, Installment, LegalCase } from '../types/legal';

type MonthScope = 'principais' | 'todos';

interface FinanceViewProps {
  cases: LegalCase[];
  installments: Installment[];
  alertDaysAhead: number;
  onNavigate: (view: AppView) => void;
  onSelectCase: (legalCase: LegalCase) => void;
  onTogglePaid: (inst: Installment, nextPaid: boolean) => void;
}

interface MonthBucket {
  key: string;
  label: string;
  isCurrent: boolean;
  received: number;
  pending: number;
  overdue: number;
  items: Installment[];
}

function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return monthKey;
  const d = new Date(year, month - 1, 1);
  const name = d.toLocaleDateString('pt-BR', { month: 'long' });
  return `${name.charAt(0).toUpperCase() + name.slice(1)}/${year}`;
}

export function FinanceView({
  cases,
  installments,
  alertDaysAhead,
  onNavigate,
  onSelectCase,
  onTogglePaid,
}: FinanceViewProps) {
  const [scope, setScope] = useState<MonthScope>('principais');

  const currentMonthKey = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);
  const [expandedMonth, setExpandedMonth] = useState<string | null>(currentMonthKey);

  const caseById = useMemo(() => {
    const map = new Map<string, LegalCase>();
    cases.forEach((c) => map.set(c.id, c));
    return map;
  }, [cases]);

  const summary = useMemo(() => {
    const totalCauseValue = cases.reduce((s, c) => s + c.caseValue, 0);
    const totalFees = cases.reduce((s, c) => s + c.feeTotal, 0);
    const totalReceived = installments.filter((i) => i.paid).reduce((s, i) => s + i.amount, 0);
    const totalPending = installments.filter((i) => !i.paid).reduce((s, i) => s + i.amount, 0);
    const openCount = installments.filter((i) => !i.paid).length;
    const paidCount = installments.filter((i) => i.paid).length;

    let overdueCount = 0;
    let overdueAmount = 0;
    let soonCount = 0;

    for (const inst of installments) {
      const level = classifyAlert(inst, alertDaysAhead);
      if (level === 'vencida') {
        overdueCount += 1;
        overdueAmount += inst.amount;
      } else if (level === 'hoje' || level === 'proxima') {
        soonCount += 1;
      }
    }

    return {
      totalCauseValue,
      totalFees,
      totalReceived,
      totalPending,
      openCount,
      paidCount,
      overdueCount,
      overdueAmount,
      soonCount,
      urgentCount: overdueCount + soonCount,
    };
  }, [cases, installments, alertDaysAhead]);

  const allMonths = useMemo<MonthBucket[]>(() => {
    const map = new Map<string, MonthBucket>();

    const ensureBucket = (key: string): MonthBucket => {
      let existing = map.get(key);
      if (!existing) {
        existing = {
          key,
          label: formatMonthLabel(key),
          isCurrent: key === currentMonthKey,
          received: 0,
          pending: 0,
          overdue: 0,
          items: [],
        };
        map.set(key, existing);
      }
      return existing;
    };

    // Sempre inclui mês anterior, atual e próximos 4 meses na visão resumida
    if (scope === 'principais') {
      const [baseYear, baseMonth] = currentMonthKey.split('-').map(Number);
      for (let offset = -1; offset <= 4; offset++) {
        const d = new Date(baseYear, baseMonth - 1 + offset, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        ensureBucket(key);
      }
    }

    for (const inst of installments) {
      const key = inst.dueDate.slice(0, 7);
      if (scope === 'principais' && !map.has(key)) {
        continue;
      }
      const bucket = ensureBucket(key);
      bucket.items.push(inst);
      if (inst.paid) {
        bucket.received += inst.amount;
      } else {
        bucket.pending += inst.amount;
        if (classifyAlert(inst, alertDaysAhead) === 'vencida') {
          bucket.overdue += inst.amount;
        }
      }
    }

    const list = Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
    for (const bucket of list) {
      bucket.items.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    }
    return list;
  }, [installments, scope, alertDaysAhead, currentMonthKey]);

  const totalMonthsAvailable = useMemo(() => {
    const keys = new Set<string>();
    for (const inst of installments) keys.add(inst.dueDate.slice(0, 7));
    return keys.size;
  }, [installments]);

  if (cases.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-12 text-center max-w-xl mx-auto mt-6">
        <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600">
          <Wallet className="w-6 h-6" />
        </div>
        <h2 className="mt-4 font-display text-xl font-bold text-slate-900">
          Sem lançamentos financeiros
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Quando você cadastrar um processo com sinal ou parcelas, o resumo mensal de honorários aparecerá aqui de forma direta.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('novo')}
          className="btn-primary-3d mt-6 min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Novo processo
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho visível apenas na impressão em PDF */}
      <div className="print-only border-b border-slate-300 pb-3 mb-4">
        <h2 className="text-xl font-bold text-slate-900">JurisControle — Resumo Financeiro</h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Gerado em {new Date().toLocaleDateString('pt-BR')} · {cases.length} processos registrados
        </p>
      </div>

      {/* Resumo objetivo — 4 valores em linha, sem gráficos */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 print-card">
          <p className="text-xs font-medium text-slate-500">Recebido</p>
          <p className="mt-1.5 font-mono text-lg sm:text-2xl font-semibold text-emerald-700 tabular-nums">
            {formatCurrency(summary.totalReceived)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.paidCount} {summary.paidCount === 1 ? 'pago' : 'pagos'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 print-card">
          <p className="text-xs font-medium text-slate-500">A receber</p>
          <p className="mt-1.5 font-mono text-lg sm:text-2xl font-semibold text-slate-900 tabular-nums">
            {formatCurrency(summary.totalPending)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.openCount} em aberto
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('atencao')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 sm:p-5 transition-colors cursor-pointer print-card"
        >
          <p className="text-xs font-medium text-slate-500">Em atraso / próx. {alertDaysAhead}d</p>
          <p
            className={`mt-1.5 font-mono text-lg sm:text-2xl font-semibold tabular-nums ${
              summary.overdueCount > 0
                ? 'text-red-700'
                : summary.soonCount > 0
                  ? 'text-amber-700'
                  : 'text-slate-900'
            }`}
          >
            {summary.overdueAmount > 0 ? formatCurrency(summary.overdueAmount) : `${summary.urgentCount}`}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.overdueCount} venc. · {summary.soonCount} próx.
          </p>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 print-card">
          <p className="text-xs font-medium text-slate-500">Total em causas</p>
          <p className="mt-1.5 font-mono text-lg sm:text-2xl font-semibold text-slate-900 tabular-nums">
            {formatCurrency(summary.totalCauseValue)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Honorários: {formatCurrency(summary.totalFees)}
          </p>
        </div>
      </section>

      {/* Fluxo mensal simplificado em lista/tabela (sem gráficos) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Fluxo de honorários por mês
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Toque em um mês para ver os lançamentos e dar baixa
            </p>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 no-print">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
              <button
                type="button"
                onClick={() => setScope('principais')}
                className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  scope === 'principais'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Próximos 6 meses
              </button>
              <button
                type="button"
                onClick={() => setScope('todos')}
                className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  scope === 'todos'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todos ({totalMonthsAvailable})
              </button>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600" />
              <span className="hidden sm:inline">Imprimir PDF</span>
            </button>
          </div>
        </div>

        {allMonths.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Nenhum lançamento registrado neste período.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {/* Cabeçalho de colunas no desktop */}
            <div className="hidden md:grid md:grid-cols-12 px-6 py-2.5 text-xs font-medium text-slate-500 border-b border-slate-100">
              <div className="col-span-4">Mês</div>
              <div className="col-span-2 text-right">Recebido</div>
              <div className="col-span-2 text-right">A receber</div>
              <div className="col-span-2 text-right">Total do mês</div>
              <div className="col-span-2 text-right">Lançamentos</div>
            </div>

            {allMonths.map((bucket) => {
              const total = bucket.received + bucket.pending;
              const isExpanded = expandedMonth === bucket.key;
              return (
                <div key={bucket.key}>
                  <button
                    type="button"
                    onClick={() => setExpandedMonth(isExpanded ? null : bucket.key)}
                    className={`w-full text-left px-4 sm:px-6 py-3.5 transition-colors cursor-pointer ${
                      isExpanded ? 'bg-slate-50/80' : 'hover:bg-slate-50/60'
                    }`}
                  >
                    {/* Desktop row */}
                    <div className="hidden md:grid md:grid-cols-12 items-center text-sm">
                      <div className="col-span-4 flex items-center gap-2 min-w-0">
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="font-semibold text-slate-900 truncate">
                          {bucket.label}
                        </span>
                        {bucket.isCurrent && (
                          <span className="text-xs font-medium text-blue-700 whitespace-nowrap shrink-0">
                            · atual
                          </span>
                        )}
                        {bucket.overdue > 0 && (
                          <span className="text-xs font-medium text-red-700 whitespace-nowrap shrink-0">
                            · atraso
                          </span>
                        )}
                      </div>
                      <div className="col-span-2 text-right font-mono tabular-nums text-emerald-700">
                        {bucket.received > 0 ? formatCurrency(bucket.received) : '—'}
                      </div>
                      <div className="col-span-2 text-right font-mono tabular-nums text-slate-700">
                        {bucket.pending > 0 ? formatCurrency(bucket.pending) : '—'}
                      </div>
                      <div className="col-span-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {total > 0 ? formatCurrency(total) : 'R$ 0,00'}
                      </div>
                      <div className="col-span-2 text-right text-xs text-slate-500 tabular-nums">
                        {bucket.items.length}{' '}
                        {bucket.items.length === 1 ? 'item' : 'itens'}
                      </div>
                    </div>

                    {/* Mobile row */}
                    <div className="md:hidden flex items-start justify-between gap-3">
                      <div className="min-w-0 flex items-start gap-2">
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            {bucket.label}
                            {bucket.isCurrent && (
                              <span className="text-xs font-medium text-blue-700 ml-1.5">
                                · atual
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                            <span className="text-emerald-700 font-medium">
                              Rec.: {formatCurrency(bucket.received)}
                            </span>
                            <span className="mx-1.5">·</span>
                            <span>Falta: {formatCurrency(bucket.pending)}</span>
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(total)}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {bucket.items.length} {bucket.items.length === 1 ? 'item' : 'itens'}
                        </p>
                      </div>
                    </div>
                  </button>

                  {/* Detalhes do mês expandido */}
                  {isExpanded && (
                    <div className="bg-slate-50/40 border-t border-slate-100 divide-y divide-slate-100">
                      {bucket.items.length === 0 ? (
                        <p className="px-6 py-4 text-xs text-slate-500">
                          Sem vencimentos previstos para este mês.
                        </p>
                      ) : (
                        bucket.items.map((inst) => {
                          const level = classifyAlert(inst, alertDaysAhead);
                          const meta = getAlertMeta(level, inst.dueDate);
                          const parent = caseById.get(inst.caseId);
                          const link = parent ? safeExternalUrl(parent.processUrl) : null;
                          return (
                            <div
                              key={inst.id}
                              className="px-4 sm:px-6 pl-10 sm:pl-12 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <button
                                    type="button"
                                    onClick={() => parent && onSelectCase(parent)}
                                    className="text-sm font-medium text-slate-900 hover:text-blue-700 text-left cursor-pointer"
                                  >
                                    {inst.clientName}
                                  </button>
                                  <span className="text-slate-300" aria-hidden="true">·</span>
                                  <span className="text-xs text-slate-600">{inst.label}</span>
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                                  <span className="font-mono tabular-nums">
                                    {formatDateBr(inst.dueDate)}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className={`font-medium ${meta.textClass}`}>
                                    {meta.label}
                                  </span>
                                  {link && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <a
                                        href={link}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-blue-700 hover:underline whitespace-nowrap shrink-0"
                                      >
                                        Autos
                                        <ExternalLink className="w-3 h-3" />
                                      </a>
                                    </>
                                  )}
                                </div>
                                {inst.isSplit && inst.splits && inst.splits.length > 0 && (
                                  <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                                    Rateado ({inst.splits.map((s) => `${s.name} ${s.percentage}%`).join(', ')}) · Sua parte:{' '}
                                    <span className="font-mono font-medium text-slate-800">
                                      {formatCurrency(getSplitBreakdown(inst.amount, inst.splits).lawyerAmount)}
                                    </span>
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                                  {formatCurrency(inst.amount)}
                                </span>
                                {inst.paid ? (
                                  <button
                                    type="button"
                                    onClick={() => onTogglePaid(inst, false)}
                                    className="btn-soft-3d min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer no-print"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    Reabrir
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onTogglePaid(inst, true)}
                                    className="btn-emerald-3d min-h-[34px] px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer no-print"
                                  >
                                    Dar baixa
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
