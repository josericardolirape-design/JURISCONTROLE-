import { useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Plus,
  Printer,
  Search,
} from 'lucide-react';
import {
  classifyAlert,
  exportCasesToCsv,
  formatCurrency,
  formatDateBr,
  safeExternalUrl,
} from '../lib/legalUtils';
import { CASE_STATUSES, CAUSE_TYPES, type LegalCase, type Installment } from '../types/legal';

interface CasesViewProps {
  cases: LegalCase[];
  installments: Installment[];
  alertDaysAhead: number;
  onSelectCase: (legalCase: LegalCase) => void;
  onNewCase: () => void;
}

export function CasesView({
  cases,
  installments,
  alertDaysAhead,
  onSelectCase,
  onNewCase,
}: CasesViewProps) {
  const [search, setSearch] = useState('');
  const [causeFilter, setCauseFilter] = useState('Todas');
  const [statusFilter, setStatusFilter] = useState('Todos');

  const statsByCase = useMemo(() => {
    const map = new Map<
      string,
      { received: number; pending: number; overdueCount: number; nextDue: string | null }
    >();
    for (const c of cases) {
      map.set(c.id, { received: 0, pending: 0, overdueCount: 0, nextDue: null });
    }
    for (const inst of installments) {
      const bucket = map.get(inst.caseId);
      if (!bucket) continue;
      if (inst.paid) {
        bucket.received += inst.amount;
      } else {
        bucket.pending += inst.amount;
        if (classifyAlert(inst, alertDaysAhead) === 'vencida') {
          bucket.overdueCount += 1;
        }
        if (!bucket.nextDue || inst.dueDate < bucket.nextDue) {
          bucket.nextDue = inst.dueDate;
        }
      }
    }
    return map;
  }, [cases, installments, alertDaysAhead]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return cases.filter((c) => {
      if (causeFilter !== 'Todas' && c.causeType !== causeFilter) return false;
      if (statusFilter !== 'Todos' && c.status !== statusFilter) return false;
      if (!term) return true;
      return (
        c.clientName.toLowerCase().includes(term) ||
        c.clientCpf.toLowerCase().includes(term) ||
        c.processNumber.toLowerCase().includes(term) ||
        c.courtCode.toLowerCase().includes(term) ||
        c.causeType.toLowerCase().includes(term)
      );
    });
  }, [cases, search, causeFilter, statusFilter]);

  return (
    <div className="space-y-5">
      <div className="print-only border-b border-slate-300 pb-3 mb-4">
        <h2 className="text-xl font-bold text-slate-900">JurisControle — Relatório de Processos</h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Gerado em {new Date().toLocaleDateString('pt-BR')} · {filtered.length} processos listados
        </p>
      </div>

      {/* Barra de busca e filtros */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between no-print">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por cliente, CPF, nº do processo ou tribunal..."
            className="w-full min-h-[42px] pl-10 pr-4 py-2 text-sm bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={causeFilter}
            onChange={(e) => setCauseFilter(e.target.value)}
            aria-label="Filtrar por tipo da causa"
            className="min-h-[42px] px-3 py-2 text-sm bg-slate-50/70 border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:border-blue-600"
          >
            <option value="Todas">Todas as causas</option>
            {CAUSE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtrar por status"
            className="min-h-[42px] px-3 py-2 text-sm bg-slate-50/70 border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:border-blue-600"
          >
            <option value="Todos">Todos os status</option>
            {CASE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={filtered.length === 0}
            className="btn-soft-3d min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            Imprimir PDF
          </button>

          <button
            type="button"
            onClick={() => exportCasesToCsv(filtered, installments)}
            disabled={filtered.length === 0}
            className="btn-soft-3d min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-600" />
            CSV
          </button>
        </div>
      </div>

      {/* Lista / Tabela */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">
              {cases.length === 0
                ? 'Você ainda não cadastrou nenhum processo.'
                : 'Nenhum processo corresponde aos filtros aplicados.'}
            </p>
            {cases.length === 0 ? (
              <button
                type="button"
                onClick={onNewCase}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Novo processo
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCauseFilter('Todas');
                  setStatusFilter('Todos');
                }}
                className="text-sm font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                    <th className="py-3.5 px-5">Cliente / CPF</th>
                    <th className="py-3.5 px-4">Processo / Causa</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Valor da causa</th>
                    <th className="py-3.5 px-4 text-right">Recebido / Aberto</th>
                    <th className="py-3.5 px-4">Próx. vencimento</th>
                    <th className="py-3.5 px-5 text-right">Autos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((c) => {
                    const st = statsByCase.get(c.id) ?? {
                      received: 0,
                      pending: 0,
                      overdueCount: 0,
                      nextDue: null,
                    };
                    const link = safeExternalUrl(c.processUrl);
                    return (
                      <tr
                        key={c.id}
                        onClick={() => onSelectCase(c)}
                        className="hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-5">
                          <p className="font-semibold text-slate-900">{c.clientName}</p>
                          <p className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                            {c.clientCpf}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="text-slate-800">
                            {c.causeType}
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span className="text-xs font-mono text-slate-600">{c.courtCode}</span>
                          </p>
                          <p className="text-xs font-mono text-slate-500 tabular-nums mt-0.5 truncate max-w-[230px]">
                            {c.processNumber || 'Número não informado'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium text-slate-700">
                          {c.status}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900">
                          {formatCurrency(c.caseValue)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums">
                          <p className="text-emerald-700 font-semibold">
                            {formatCurrency(st.received)}
                          </p>
                          <p className="text-slate-500 mt-0.5">{formatCurrency(st.pending)}</p>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {st.overdueCount > 0 ? (
                            <span className="font-medium text-red-700 tabular-nums">
                              {st.overdueCount} atrasada{st.overdueCount > 1 ? 's' : ''}
                            </span>
                          ) : st.nextDue ? (
                            <span className="font-mono text-slate-700 tabular-nums">
                              {formatDateBr(st.nextDue)}
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-medium">Quitado</span>
                          )}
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
                              Acessar
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Cards */}
            <div className="lg:hidden divide-y divide-slate-100">
              {filtered.map((c) => {
                const st = statsByCase.get(c.id) ?? {
                  received: 0,
                  pending: 0,
                  overdueCount: 0,
                  nextDue: null,
                };
                const link = safeExternalUrl(c.processUrl);
                return (
                  <div
                    key={c.id}
                    onClick={() => onSelectCase(c)}
                    className="p-4 active:bg-slate-50 space-y-2.5 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 text-base truncate">
                          {c.clientName}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {c.causeType} · {c.courtCode} · {c.status}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatCurrency(c.caseValue)}
                      </span>
                    </div>

                    <div className="text-xs font-mono text-slate-500 tabular-nums flex flex-wrap gap-x-2 gap-y-0.5">
                      <span>{c.clientCpf}</span>
                      {c.processNumber && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{c.processNumber}</span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-xs">
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="text-emerald-700 font-medium">
                          Pago: {formatCurrency(st.received)}
                        </span>
                        <span className="text-slate-600">
                          Aberto: {formatCurrency(st.pending)}
                        </span>
                      </div>

                      {st.overdueCount > 0 ? (
                        <span className="text-red-700 font-semibold">
                          {st.overdueCount} atrasada{st.overdueCount > 1 ? 's' : ''}
                        </span>
                      ) : link ? (
                        <a
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 font-medium text-blue-700 whitespace-nowrap shrink-0"
                        >
                          Abrir autos
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
