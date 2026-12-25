import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Plus,
  Printer,
  RotateCcw,
  Users,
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
type SplitFilter = 'todos' | 'rateados';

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

interface RecipientRow {
  key: string;
  name: string;
  oabNumber: string;
  isOwner: boolean;
  received: number;
  pending: number;
  total: number;
  count: number;
  entries: Array<{
    instId: string;
    caseId: string;
    clientName: string;
    label: string;
    dueDate: string;
    paid: boolean;
    percentage: number;
    amount: number;
  }>;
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
  const [splitFilter, setSplitFilter] = useState<SplitFilter>('todos');
  const [expandedRecipient, setExpandedRecipient] = useState<string | null>(null);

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

  // Relatório consolidado: quem e quanto vai receber (Escritório + cada colega com OAB)
  const recipientReport = useMemo<RecipientRow[]>(() => {
    const owner: RecipientRow = {
      key: '__owner__',
      name: 'Seu escritório (Titular)',
      oabNumber: '',
      isOwner: true,
      received: 0,
      pending: 0,
      total: 0,
      count: 0,
      entries: [],
    };
    const colleaguesMap = new Map<string, RecipientRow>();

    for (const inst of installments) {
      const hasSplit = Boolean(inst.isSplit && inst.splits && inst.splits.length > 0);
      const breakdown = getSplitBreakdown(inst.amount, hasSplit ? inst.splits : []);

      // Parte do titular
      owner.total += breakdown.lawyerAmount;
      if (inst.paid) {
        owner.received += breakdown.lawyerAmount;
      } else {
        owner.pending += breakdown.lawyerAmount;
      }
      if (breakdown.lawyerAmount > 0) {
        owner.count += 1;
        owner.entries.push({
          instId: inst.id,
          caseId: inst.caseId,
          clientName: inst.clientName,
          label: inst.label,
          dueDate: inst.dueDate,
          paid: inst.paid,
          percentage: breakdown.lawyerPct,
          amount: breakdown.lawyerAmount,
        });
      }

      // Parte de cada colega
      if (hasSplit && inst.splits) {
        for (const sp of inst.splits) {
          const share = Number(((inst.amount * (sp.percentage || 0)) / 100).toFixed(2));
          if (share <= 0 && !sp.percentage) continue;
          const mapKey = sp.colleagueId || `${sp.name.toLowerCase()}|${sp.oabNumber.toLowerCase()}`;
          let row = colleaguesMap.get(mapKey);
          if (!row) {
            row = {
              key: mapKey,
              name: sp.name,
              oabNumber: sp.oabNumber,
              isOwner: false,
              received: 0,
              pending: 0,
              total: 0,
              count: 0,
              entries: [],
            };
            colleaguesMap.set(mapKey, row);
          } else if (!row.oabNumber && sp.oabNumber) {
            row.oabNumber = sp.oabNumber;
          }
          row.total += share;
          if (inst.paid) {
            row.received += share;
          } else {
            row.pending += share;
          }
          row.count += 1;
          row.entries.push({
            instId: inst.id,
            caseId: inst.caseId,
            clientName: inst.clientName,
            label: inst.label,
            dueDate: inst.dueDate,
            paid: inst.paid,
            percentage: sp.percentage,
            amount: share,
          });
        }
      }
    }

    const colleaguesList = Array.from(colleaguesMap.values()).sort((a, b) => b.total - a.total);
    for (const r of [owner, ...colleaguesList]) {
      r.entries.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    }
    return [owner, ...colleaguesList];
  }, [installments]);

  const colleaguesRepasseTotal = useMemo(
    () => recipientReport.filter((r) => !r.isOwner).reduce((s, r) => s + r.total, 0),
    [recipientReport],
  );
  const colleaguesPendingTotal = useMemo(
    () => recipientReport.filter((r) => !r.isOwner).reduce((s, r) => s + r.pending, 0),
    [recipientReport],
  );
  const hasAnySplit = recipientReport.length > 1;

  const filteredInstallments = useMemo(() => {
    if (splitFilter === 'rateados') {
      return installments.filter((i) => i.isSplit && i.splits && i.splits.length > 0);
    }
    return installments;
  }, [installments, splitFilter]);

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

    if (scope === 'principais' && splitFilter === 'todos') {
      const [baseYear, baseMonth] = currentMonthKey.split('-').map(Number);
      for (let offset = -1; offset <= 4; offset++) {
        const d = new Date(baseYear, baseMonth - 1 + offset, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        ensureBucket(key);
      }
    }

    for (const inst of filteredInstallments) {
      const key = inst.dueDate.slice(0, 7);
      if (scope === 'principais' && splitFilter === 'todos' && !map.has(key)) {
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
  }, [filteredInstallments, scope, splitFilter, alertDaysAhead, currentMonthKey]);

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
          Quando você cadastrar um processo com sinal ou parcelas, o resumo de honorários e o relatório de rateio por advogado aparecerão aqui.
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
        <h2 className="text-xl font-bold text-slate-900">
          JurisControle — Relatório Financeiro e Rateio
        </h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Gerado em {new Date().toLocaleDateString('pt-BR')} · {cases.length} processos registrados
        </p>
      </div>

      {/* Resumo objetivo — 4 valores em linha */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 print-card">
          <p className="text-xs font-medium text-slate-500">Total de honorários</p>
          <p className="mt-1.5 font-mono text-lg sm:text-2xl font-semibold text-slate-900 tabular-nums">
            {formatCurrency(summary.totalFees)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {cases.length} {cases.length === 1 ? 'processo' : 'processos'}
          </p>
        </div>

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
      </section>

      {/* Relatório de rateio: quem e quanto vai receber */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden print-card">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Users className="w-4 h-4 text-blue-700 shrink-0 mt-1" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Quem e quanto vai receber (rateio)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {hasAnySplit
                  ? `Repasse total aos colegas: ${formatCurrency(colleaguesRepasseTotal)} (em aberto: ${formatCurrency(colleaguesPendingTotal)}). Clique no nome para ver as parcelas.`
                  : 'Nenhuma parcela está rateada no momento. 100% dos honorários ficam com seu escritório.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer no-print"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>Imprimir relatório PDF</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {/* Cabeçalho desktop */}
          <div className="hidden md:grid md:grid-cols-12 px-6 py-2.5 text-xs font-medium text-slate-500 border-b border-slate-100">
            <div className="col-span-5">Beneficiário / OAB</div>
            <div className="col-span-2 text-right">Já recebido</div>
            <div className="col-span-2 text-right">A receber</div>
            <div className="col-span-2 text-right">Total</div>
            <div className="col-span-1 text-right">Parc.</div>
          </div>

          {recipientReport.map((row) => {
            const isOpen = expandedRecipient === row.key;
            return (
              <div key={row.key}>
                <button
                  type="button"
                  onClick={() => setExpandedRecipient(isOpen ? null : row.key)}
                  className={`w-full text-left px-4 sm:px-6 py-3.5 transition-colors cursor-pointer ${
                    isOpen ? 'bg-slate-50/80' : 'hover:bg-slate-50/60'
                  }`}
                >
                  {/* Desktop */}
                  <div className="hidden md:grid md:grid-cols-12 items-center text-sm">
                    <div className="col-span-5 flex items-center gap-2 min-w-0">
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 no-print" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 no-print" />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{row.name}</p>
                        {row.oabNumber && (
                          <p className="text-xs font-mono text-slate-500 truncate">
                            OAB {row.oabNumber}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="col-span-2 text-right font-mono tabular-nums text-emerald-700">
                      {formatCurrency(row.received)}
                    </div>
                    <div className="col-span-2 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(row.pending)}
                    </div>
                    <div className="col-span-2 text-right font-mono font-bold tabular-nums text-slate-900">
                      {formatCurrency(row.total)}
                    </div>
                    <div className="col-span-1 text-right text-xs font-mono text-slate-500 tabular-nums">
                      {row.count}
                    </div>
                  </div>

                  {/* Mobile */}
                  <div className="md:hidden flex items-start justify-between gap-3">
                    <div className="min-w-0 flex items-start gap-2">
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 no-print" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 no-print" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">{row.name}</p>
                        {row.oabNumber && (
                          <p className="text-xs font-mono text-slate-500">OAB {row.oabNumber}</p>
                        )}
                        <p className="mt-1 text-xs text-slate-500 tabular-nums">
                          <span className="text-emerald-700 font-medium">
                            Rec.: {formatCurrency(row.received)}
                          </span>
                          <span className="mx-1.5">·</span>
                          <span>A rec.: {formatCurrency(row.pending)}</span>
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {formatCurrency(row.total)}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {row.count} {row.count === 1 ? 'parc.' : 'parc.'}
                      </p>
                    </div>
                  </div>
                </button>

                {isOpen && row.entries.length > 0 && (
                  <div className="bg-slate-50/40 border-t border-slate-100 divide-y divide-slate-100">
                    {row.entries.map((entry) => {
                      const parent = caseById.get(entry.caseId);
                      return (
                        <div
                          key={`${row.key}-${entry.instId}`}
                          className="px-4 sm:px-6 pl-10 sm:pl-12 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => parent && onSelectCase(parent)}
                              className="font-medium text-slate-900 hover:text-blue-700 text-left cursor-pointer"
                            >
                              {entry.clientName}
                            </button>
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span className="text-slate-600">{entry.label}</span>
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span className="font-mono text-slate-500 tabular-nums">
                              {formatDateBr(entry.dueDate)}
                            </span>
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span className={entry.paid ? 'text-emerald-700 font-medium' : 'text-slate-600'}>
                              {entry.paid ? 'Pago' : 'Em aberto'}
                            </span>
                          </div>
                          <div className="font-mono tabular-nums text-slate-900 shrink-0">
                            <span className="text-slate-500 mr-1.5">{entry.percentage}%</span>
                            <span className="font-semibold">{formatCurrency(entry.amount)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Fluxo mensal simplificado em lista/tabela */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Fluxo de honorários por mês
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Toque em um mês para ver os lançamentos, o rateio e dar baixa
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
              <button
                type="button"
                onClick={() => setSplitFilter('todos')}
                className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  splitFilter === 'todos'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todas
              </button>
              <button
                type="button"
                onClick={() => setSplitFilter('rateados')}
                className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  splitFilter === 'rateados'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Só com rateio
              </button>
            </div>

            {splitFilter === 'todos' && (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
                <button
                  type="button"
                  onClick={() => setScope('principais')}
                  className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                  className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    scope === 'todos'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Todos ({totalMonthsAvailable})
                </button>
              </div>
            )}
          </div>
        </div>

        {allMonths.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {splitFilter === 'rateados'
              ? 'Nenhuma parcela possui rateio configurado.'
              : 'Nenhum lançamento registrado neste período.'}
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
              const isExpanded = expandedMonth === bucket.key || splitFilter === 'rateados';
              return (
                <div key={bucket.key}>
                  <button
                    type="button"
                    onClick={() => setExpandedMonth(expandedMonth === bucket.key ? null : bucket.key)}
                    className={`w-full text-left px-4 sm:px-6 py-3.5 transition-colors cursor-pointer ${
                      isExpanded ? 'bg-slate-50/80' : 'hover:bg-slate-50/60'
                    }`}
                  >
                    {/* Desktop row */}
                    <div className="hidden md:grid md:grid-cols-12 items-center text-sm">
                      <div className="col-span-4 flex items-center gap-2 min-w-0">
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 no-print" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 no-print" />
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
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 no-print" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 no-print" />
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
                          const hasSplit = Boolean(inst.isSplit && inst.splits && inst.splits.length > 0);
                          const bd = getSplitBreakdown(inst.amount, hasSplit ? inst.splits : []);
                          return (
                            <div
                              key={inst.id}
                              className="px-4 sm:px-6 pl-10 sm:pl-12 py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
                            >
                              <div className="min-w-0 space-y-1">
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
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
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
                                        className="inline-flex items-center gap-1 text-blue-700 hover:underline whitespace-nowrap shrink-0 no-print"
                                      >
                                        Autos
                                        <ExternalLink className="w-3 h-3" />
                                      </a>
                                    </>
                                  )}
                                </div>
                                {hasSplit && inst.splits && (
                                  <div className="text-[11px] text-slate-700 space-y-0.5 pt-0.5 tabular-nums">
                                    <p className="font-medium text-slate-900">
                                      Sua parte: {bd.lawyerPct}% ({formatCurrency(bd.lawyerAmount)})
                                    </p>
                                    {inst.splits.map((s, idx) => (
                                      <p key={`${s.colleagueId}-${idx}`}>
                                        {s.name}
                                        {s.oabNumber ? ` · OAB ${s.oabNumber}` : ''}:{' '}
                                        <span className="font-mono font-medium">
                                          {s.percentage}% ({formatCurrency((inst.amount * s.percentage) / 100)})
                                        </span>
                                      </p>
                                    ))}
                                  </div>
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
