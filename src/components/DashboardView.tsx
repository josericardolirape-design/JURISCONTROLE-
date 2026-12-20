import { useMemo } from 'react';
import {
  ArrowUpRight,
  BellRing,
  Camera,
  CheckCircle2,
  Database,
  ExternalLink,
  Plus,
  Printer,
  Scale,
} from 'lucide-react';
import {
  classifyAlert,
  formatCurrency,
  formatDateBr,
  getAlertMeta,
  safeExternalUrl,
} from '../lib/legalUtils';
import type { AppView, Installment, LegalCase } from '../types/legal';

interface DashboardViewProps {
  cases: LegalCase[];
  installments: Installment[];
  alertDaysAhead: number;
  seeding: boolean;
  onSeedExamples: () => void;
  onNavigate: (view: AppView) => void;
  onSelectCase: (legalCase: LegalCase) => void;
  onTogglePaid: (inst: Installment, nextPaid: boolean) => void;
  onOpenScanner: () => void;
}

export function DashboardView({
  cases,
  installments,
  alertDaysAhead,
  seeding,
  onSeedExamples,
  onNavigate,
  onSelectCase,
  onTogglePaid,
  onOpenScanner,
}: DashboardViewProps) {
  const caseById = useMemo(() => {
    const map = new Map<string, LegalCase>();
    cases.forEach((c) => map.set(c.id, c));
    return map;
  }, [cases]);

  const metrics = useMemo(() => {
    const totalCauseValue = cases.reduce((s, c) => s + c.caseValue, 0);
    const totalReceived = installments.filter((i) => i.paid).reduce((s, i) => s + i.amount, 0);
    const totalPending = installments.filter((i) => !i.paid).reduce((s, i) => s + i.amount, 0);

    const overdue = installments.filter((i) => classifyAlert(i, alertDaysAhead) === 'vencida');
    const dueSoon = installments.filter((i) => {
      const level = classifyAlert(i, alertDaysAhead);
      return level === 'hoje' || level === 'proxima';
    });

    const alertAmount = [...overdue, ...dueSoon].reduce((s, i) => s + i.amount, 0);
    return {
      totalCauseValue,
      totalReceived,
      totalPending,
      overdueCount: overdue.length,
      dueSoonCount: dueSoon.length,
      alertTotalCount: overdue.length + dueSoon.length,
      alertAmount,
      urgentList: [...overdue, ...dueSoon]
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, 6),
    };
  }, [cases, installments, alertDaysAhead]);

  // Fluxo financeiro mensal (6 meses: -2 até +3 relativo ao mês atual)
  const monthlySeries = useMemo(() => {
    const now = new Date();
    const months: Array<{
      key: string;
      label: string;
      received: number;
      pending: number;
    }> = [];

    for (let offset = -2; offset <= 3; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
      months.push({
        key,
        label: label.charAt(0).toUpperCase() + label.slice(1),
        received: 0,
        pending: 0,
      });
    }

    for (const inst of installments) {
      const monthKey = inst.dueDate.slice(0, 7);
      const bucket = months.find((m) => m.key === monthKey);
      if (!bucket) continue;
      if (inst.paid) bucket.received += inst.amount;
      else bucket.pending += inst.amount;
    }

    const maxVal = Math.max(
      1,
      ...months.map((m) => Math.max(m.received + m.pending, m.received, m.pending)),
    );
    return { months, maxVal };
  }, [installments]);

  if (cases.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-12 text-center max-w-2xl mx-auto mt-6">
        <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
          <Scale className="w-6 h-6" />
        </div>
        <h2 className="mt-5 font-display text-2xl font-bold text-slate-900">
          Nenhum processo cadastrado ainda
        </h2>
        <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed max-w-lg mx-auto">
          Cadastre seu primeiro cliente com CPF, endereço, valor da causa, sinal e parcelas para acompanhar alertas de vencimento e links automáticos dos tribunais.
        </p>
        <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('novo')}
            className="btn-primary-3d w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Cadastrar primeiro processo
          </button>
          <button
            type="button"
            onClick={onSeedExamples}
            disabled={seeding}
            className="btn-soft-3d w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Database className="w-4 h-4" />
            {seeding ? 'Carregando...' : 'Carregar 3 exemplos'}
          </button>
          <button
            type="button"
            onClick={onOpenScanner}
            className="btn-soft-3d w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-4 h-4 text-blue-700" />
            Digitalizar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho visível apenas na impressão em PDF */}
      <div className="print-only border-b border-slate-300 pb-3 mb-4">
        <h2 className="text-xl font-bold text-slate-900">JurisControle — Relatório Geral</h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Gerado em {new Date().toLocaleDateString('pt-BR')} · {cases.length} processos registrados
        </p>
      </div>

      {/* Barra discreta de ações rápidas */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 no-print">
        <p className="text-xs text-slate-500">
          Resumo financeiro e vencimentos do escritório
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenScanner}
            className="btn-soft-3d min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-blue-700" />
            Digitalizar
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-soft-3d min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            Imprimir PDF
          </button>
        </div>
      </div>

      {/* Faixa de KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 print-card">
          <p className="text-xs font-medium text-slate-500">Valor total em causas</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatCurrency(metrics.totalCauseValue)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {cases.length} {cases.length === 1 ? 'processo registrado' : 'processos registrados'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Honorários recebidos</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {formatCurrency(metrics.totalReceived)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Sinais e parcelas quitadas
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Saldo a receber</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatCurrency(metrics.totalPending)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {installments.filter((i) => !i.paid).length} lançamentos em aberto
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('alertas')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Alertas de vencimento</p>
            <BellRing
              className={`w-4 h-4 ${
                metrics.overdueCount > 0
                  ? 'text-red-700'
                  : metrics.dueSoonCount > 0
                    ? 'text-amber-700'
                    : 'text-slate-400'
              }`}
            />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              metrics.overdueCount > 0
                ? 'text-red-700'
                : metrics.dueSoonCount > 0
                  ? 'text-amber-700'
                  : 'text-slate-900'
            }`}
          >
            {metrics.alertTotalCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {metrics.overdueCount} vencidas · {metrics.dueSoonCount} próximos {alertDaysAhead} dias
          </p>
        </button>
      </section>

      {/* Grid central: Gráfico + Alertas imediatos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Gráfico de fluxo mensal */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Fluxo de honorários por mês
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparativo entre valores quitados e previstos
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                Recebido
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                A receber
              </span>
            </div>
          </div>

          <div className="mt-6 flex-1 min-h-[210px] grid grid-cols-6 gap-2 sm:gap-4 items-end border-b border-slate-200 pb-3 pt-4">
            {monthlySeries.months.map((m) => {
              const recPct = Math.round((m.received / monthlySeries.maxVal) * 100);
              const pendPct = Math.round((m.pending / monthlySeries.maxVal) * 100);
              const total = m.received + m.pending;
              return (
                <div key={m.key} className="flex flex-col items-center h-full justify-end gap-2">
                  <span className="font-mono text-[10px] sm:text-xs text-slate-500 tabular-nums truncate max-w-full">
                    {total > 0 ? formatCurrency(total).replace(',00', '') : 'R$ 0'}
                  </span>
                  <div className="w-full max-w-[44px] h-[145px] flex flex-col justify-end gap-0.5">
                    {m.pending > 0 && (
                      <div
                        style={{ height: `${Math.max(4, pendPct)}%` }}
                        className="w-full bg-blue-600 rounded-t-sm transition-all duration-200"
                        title={`A receber em ${m.label}: ${formatCurrency(m.pending)}`}
                      />
                    )}
                    {m.received > 0 && (
                      <div
                        style={{ height: `${Math.max(4, recPct)}%` }}
                        className={`w-full bg-emerald-600 transition-all duration-200 ${
                          m.pending > 0 ? 'rounded-b-sm' : 'rounded-sm'
                        }`}
                        title={`Recebido em ${m.label}: ${formatCurrency(m.received)}`}
                      />
                    )}
                    {total === 0 && <div className="w-full h-1 bg-slate-100 rounded-sm" />}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-6 gap-2 sm:gap-4 pt-2.5">
            {monthlySeries.months.map((m) => (
              <span key={m.key} className="text-center text-xs font-medium text-slate-600">
                {m.label}
              </span>
            ))}
          </div>
        </section>

        {/* Alertas prioritários */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Atenção imediata
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Atrasadas e vencendo nos próximos {alertDaysAhead} dias
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('alertas')}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ver todos
            </button>
          </div>

          {metrics.urgentList.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
              <p className="mt-2.5 text-sm font-medium text-slate-900">Tudo em dia</p>
              <p className="mt-1 text-xs text-slate-500 max-w-xs">
                Nenhuma parcela vencida ou com vencimento nos próximos {alertDaysAhead} dias.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1">
              {metrics.urgentList.map((inst) => {
                const level = classifyAlert(inst, alertDaysAhead);
                const meta = getAlertMeta(level, inst.dueDate);
                const parent = caseById.get(inst.caseId);
                const link = parent ? safeExternalUrl(parent.processUrl) : null;
                return (
                  <div key={inst.id} className="py-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => parent && onSelectCase(parent)}
                        className="text-sm font-semibold text-slate-900 hover:text-blue-700 truncate block max-w-full text-left cursor-pointer"
                      >
                        {inst.clientName}
                      </button>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                        <span>{inst.label}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{formatDateBr(inst.dueDate)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium ${meta.textClass}`}>{meta.label}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-xs">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(inst.amount)}
                        </span>
                        {link && (
                          <a
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline whitespace-nowrap shrink-0"
                          >
                            Processo
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onTogglePaid(inst, true)}
                      className="btn-emerald-3d min-h-[38px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer no-print"
                    >
                      Dar baixa
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Processos recentes */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Processos recentes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Clique em qualquer registro para ver parcelas, CPF e endereço
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('processos')}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ver carteira completa
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Tabela Desktop */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-5">Cliente</th>
                <th className="py-3 px-4">Causa / Tribunal</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Valor da causa</th>
                <th className="py-3 px-4 text-right">Honorários</th>
                <th className="py-3 px-5 text-right">Consulta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cases.slice(0, 6).map((c) => {
                const link = safeExternalUrl(c.processUrl);
                return (
                  <tr
                    key={c.id}
                    onClick={() => onSelectCase(c)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-5">
                      <p className="font-semibold text-slate-900">{c.clientName}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        {c.clientCpf}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">
                      <span>{c.causeType}</span>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="text-slate-500 font-mono text-xs">{c.courtCode}</span>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium text-slate-700">{c.status}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {formatCurrency(c.caseValue)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(c.feeTotal)}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      {link ? (
                        <a
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                        >
                          Abrir autos
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">Sem link</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Cards Mobile */}
        <div className="md:hidden divide-y divide-slate-100">
          {cases.slice(0, 6).map((c) => {
            const link = safeExternalUrl(c.processUrl);
            return (
              <div
                key={c.id}
                onClick={() => onSelectCase(c)}
                className="p-4 active:bg-slate-50 space-y-2 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{c.clientName}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {c.causeType} · {c.courtCode} · {c.status}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums shrink-0">
                    {formatCurrency(c.feeTotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="font-mono text-slate-500 tabular-nums">{c.clientCpf}</span>
                  {link && (
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 font-medium text-blue-700 whitespace-nowrap shrink-0"
                    >
                      Abrir processo
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
