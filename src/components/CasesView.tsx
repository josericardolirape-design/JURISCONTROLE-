import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Mic,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  Search,
  X,
} from 'lucide-react';
import {
  buildWhatsAppUrl,
  classifyAlert,
  exportCasesToCsv,
  formatDateBr,
  getCaseMissingFields,
  getCasePhones,
  getWhatsappPhone,
  safeExternalUrl,
} from '../lib/legalUtils';
import {
  CASE_STATUSES,
  CAUSE_TYPES,
  type CaseAudio,
  type CaseDocument,
  type Installment,
  type LegalCase,
} from '../types/legal';
import { WhatsAppIcon } from './WhatsAppIcon';

interface CasesViewProps {
  cases: LegalCase[];
  installments: Installment[];
  caseAudios: CaseAudio[];
  caseDocuments: CaseDocument[];
  alertDaysAhead: number;
  onSelectCase: (legalCase: LegalCase) => void;
  onOpenAudios: (legalCase: LegalCase) => void;
  onOpenDocuments: (legalCase: LegalCase) => void;
  onEditCase: (legalCase: LegalCase) => void;
  onNewCase: () => void;
  onOpenScanner: () => void;
}

type QuickStatusFilter =
  | 'Todos'
  | 'Incompletos'
  | 'Sem ação'
  | 'Com atraso'
  | (typeof CASE_STATUSES)[number];

function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

export function CasesView({
  cases,
  installments,
  caseAudios,
  caseDocuments,
  alertDaysAhead,
  onSelectCase,
  onOpenAudios,
  onOpenDocuments,
  onEditCase,
  onNewCase,
  onOpenScanner,
}: CasesViewProps) {
  const [search, setSearch] = useState('');
  const [causeFilter, setCauseFilter] = useState('Todas');
  const [courtFilter, setCourtFilter] = useState('Todos');
  const [statusFilter, setStatusFilter] = useState<QuickStatusFilter>('Todos');
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

  const availableCourts = useMemo(() => {
    const set = new Set<string>();
    for (const c of cases) {
      if (c.courtCode) set.add(c.courtCode);
      if (c.originCourtCode) set.add(c.originCourtCode);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [cases]);

  const overdueCaseCount = useMemo(() => {
    let count = 0;
    for (const st of statsByCase.values()) {
      if (st.overdueCount > 0) count += 1;
    }
    return count;
  }, [statsByCase]);

  const missingByCase = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const c of cases) {
      map.set(c.id, getCaseMissingFields(c));
    }
    return map;
  }, [cases]);

  const incompleteCaseCount = useMemo(() => {
    let count = 0;
    for (const list of missingByCase.values()) {
      if (list.length > 0) count += 1;
    }
    return count;
  }, [missingByCase]);

  const missingActionCount = useMemo(
    () => cases.filter((c) => c.status !== 'Encerrado' && !c.actionType?.trim()).length,
    [cases],
  );

  const audioCountByCase = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of caseAudios) {
      map.set(a.caseId, (map.get(a.caseId) ?? 0) + 1);
    }
    return map;
  }, [caseAudios]);

  const docCountByCase = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of caseDocuments) {
      if (d.caseId) {
        map.set(d.caseId, (map.get(d.caseId) ?? 0) + 1);
      }
    }
    return map;
  }, [caseDocuments]);

  const filtered = useMemo(() => {
    const rawTerm = search.trim().toLowerCase();
    const digitTerm = onlyDigits(rawTerm);

    return cases.filter((c) => {
      if (causeFilter !== 'Todas' && c.causeType !== causeFilter) return false;
      if (
        courtFilter !== 'Todos' &&
        c.courtCode !== courtFilter &&
        c.originCourtCode !== courtFilter
      ) {
        return false;
      }

      if (statusFilter === 'Incompletos') {
        const missing = missingByCase.get(c.id) ?? [];
        if (missing.length === 0) return false;
      } else if (statusFilter === 'Sem ação') {
        if (c.status === 'Encerrado' || Boolean(c.actionType?.trim())) return false;
      } else if (statusFilter === 'Com atraso') {
        const st = statsByCase.get(c.id);
        if (!st || st.overdueCount === 0) return false;
      } else if (statusFilter !== 'Todos' && c.status !== statusFilter) {
        return false;
      }

      if (!rawTerm) return true;

      const phones = getCasePhones(c);
      const phoneMatch = phones.some((p) => p.number.toLowerCase().includes(rawTerm));

      const textMatch =
        c.clientName.toLowerCase().includes(rawTerm) ||
        c.clientCpf.toLowerCase().includes(rawTerm) ||
        c.clientPhone.toLowerCase().includes(rawTerm) ||
        phoneMatch ||
        c.clientAddress.toLowerCase().includes(rawTerm) ||
        c.processNumber.toLowerCase().includes(rawTerm) ||
        (c.originProcessNumber || '').toLowerCase().includes(rawTerm) ||
        c.courtCode.toLowerCase().includes(rawTerm) ||
        (c.originCourtCode || '').toLowerCase().includes(rawTerm) ||
        c.causeType.toLowerCase().includes(rawTerm) ||
        c.status.toLowerCase().includes(rawTerm) ||
        (c.notes || '').toLowerCase().includes(rawTerm);

      if (textMatch) return true;

      // Busca inteligente por números sem pontuação (CPF, telefone ou CNJ)
      if (digitTerm.length >= 3) {
        return (
          onlyDigits(c.clientCpf).includes(digitTerm) ||
          onlyDigits(c.clientPhone).includes(digitTerm) ||
          phones.some((p) => onlyDigits(p.number).includes(digitTerm)) ||
          onlyDigits(c.processNumber).includes(digitTerm) ||
          onlyDigits(c.originProcessNumber || '').includes(digitTerm)
        );
      }

      return false;
    });
  }, [cases, search, causeFilter, courtFilter, statusFilter, statsByCase, missingByCase]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    causeFilter !== 'Todas' ||
    courtFilter !== 'Todos' ||
    statusFilter !== 'Todos';

  function clearFilters() {
    setSearch('');
    setCauseFilter('Todas');
    setCourtFilter('Todos');
    setStatusFilter('Todos');
  }

  async function handleCopyProcessNumber(caseId: string, processNumber: string) {
    try {
      await navigator.clipboard.writeText(processNumber);
      setCopiedId(caseId);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === caseId ? null : curr));
      }, 1800);
    } catch {
      // Silencioso caso clipboard não esteja disponível
    }
  }

  const quickTabs: Array<{ id: QuickStatusFilter; label: string; count?: number }> = [
    { id: 'Todos', label: 'Todos', count: cases.length },
    ...(incompleteCaseCount > 0
      ? [{ id: 'Incompletos' as QuickStatusFilter, label: 'Incompletos', count: incompleteCaseCount }]
      : []),
    ...(missingActionCount > 0
      ? [{ id: 'Sem ação' as QuickStatusFilter, label: 'Sem ação', count: missingActionCount }]
      : []),
    ...(overdueCaseCount > 0
      ? [{ id: 'Com atraso' as QuickStatusFilter, label: 'Com atraso', count: overdueCaseCount }]
      : []),
    ...CASE_STATUSES.map((s) => ({
      id: s as QuickStatusFilter,
      label: s,
    })),
  ];

  return (
    <div className="space-y-4">
      <div className="print-only border-b border-slate-300 pb-3 mb-4">
        <h2 className="text-xl font-bold text-slate-900">JurisControle — Relatório de Processos</h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Gerado em {new Date().toLocaleDateString('pt-BR')} · {filtered.length} processos listados
        </p>
      </div>

      {/* Estado inicial totalmente limpo */}
      {cases.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-12 text-center max-w-xl mx-auto mt-6">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            Nenhum processo cadastrado
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Cadastre seu primeiro cliente com CPF, telefone, número CNJ e honorários. Depois você encontra qualquer processo aqui em segundos.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={onNewCase}
              className="btn-primary-3d w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Cadastrar primeiro processo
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
      ) : (
        <>
          {/* Ações do departamento Processos + Busca principal */}
          <div className="space-y-3 no-print">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar nome, CPF, telefone ou CNJ"
                  aria-label="Buscar processos"
                  className="w-full min-h-[46px] pl-11 pr-10 py-2 text-sm sm:text-base bg-white border border-slate-300 rounded-xl shadow-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Limpar busca"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenScanner}
                  className="btn-soft-3d min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-blue-700 shrink-0" />
                  Digitalizar docs
                </button>
                <button
                  type="button"
                  onClick={onNewCase}
                  className="btn-primary-3d min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  Novo processo
                </button>
              </div>
            </div>

            {/* Filtros de status em 1 clique + seletores compactos e ações */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl w-full lg:w-auto">
                {quickTabs.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStatusFilter(item.id)}
                    className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      statusFilter === item.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                    {typeof item.count === 'number' && (
                      <span
                        className={`font-mono ml-1 tabular-nums ${
                          item.id === 'Com atraso' || item.id === 'Incompletos'
                            ? 'text-red-700'
                            : item.id === 'Sem ação'
                              ? 'text-amber-700'
                              : 'opacity-70'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  value={causeFilter}
                  onChange={(e) => setCauseFilter(e.target.value)}
                  aria-label="Filtrar por tipo da causa"
                  className="min-h-[38px] flex-1 sm:flex-none min-w-[140px] px-3 py-1.5 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:border-blue-600"
                >
                  <option value="Todas">Todas as causas</option>
                  {CAUSE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>

                {availableCourts.length >= 2 && (
                  <select
                    value={courtFilter}
                    onChange={(e) => setCourtFilter(e.target.value)}
                    aria-label="Filtrar por tribunal"
                    className="min-h-[38px] px-3 py-1.5 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:border-blue-600"
                  >
                    <option value="Todos">Todos tribunais</option>
                    {availableCourts.map((court) => (
                      <option key={court} value={court}>
                        {court}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => window.print()}
                  disabled={filtered.length === 0}
                  className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-600" />
                  PDF
                </button>

                <button
                  type="button"
                  onClick={() => exportCasesToCsv(filtered, installments)}
                  disabled={filtered.length === 0}
                  className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-slate-600" />
                  CSV
                </button>
              </div>
            </div>

            {hasActiveFilters && (
              <div className="flex items-center justify-between gap-3 text-xs text-slate-600 px-1">
                <span className="tabular-nums">
                  Mostrando {filtered.length} de {cases.length} processos
                </span>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Limpar filtros
                </button>
              </div>
            )}
          </div>

          {/* Lista / Tabela */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filtered.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900">
                  Nenhum processo encontrado com essa busca.
                </p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-sm font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  Limpar busca e filtros
                </button>
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-left text-xs font-medium text-slate-500">
                        <th className="py-3 px-5">Cliente / CPF</th>
                        <th className="py-3 px-4">Processo / Tribunal</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Próx. vencimento</th>
                        <th className="py-3 px-4">Cadastro</th>
                        <th className="py-3 px-5 text-right">Ações</th>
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
                        const missing = missingByCase.get(c.id) ?? [];
                        const link = safeExternalUrl(c.processUrl);
                        const waPhone = getWhatsappPhone(c);
                        const waUrl = buildWhatsAppUrl(
                          waPhone,
                          `Olá ${c.clientName}, aqui é do escritório jurídico referente ao seu processo${c.processNumber ? ` ${c.processNumber}` : ''}.`,
                        );
                        return (
                          <tr
                            key={c.id}
                            onClick={() => onSelectCase(c)}
                            className="hover:bg-slate-50 transition-colors cursor-pointer"
                          >
                            <td className="py-3.5 px-5">
                              <p className="font-semibold text-slate-900">{c.clientName}</p>
                              <p className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                                {c.clientCpf || 'CPF pendente'}
                                {waPhone ? ` · ${waPhone}` : ''}
                              </p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="text-slate-800">
                                {c.causeType}
                                <span className="text-slate-400 mx-1.5">·</span>
                                <span className="text-xs font-mono text-slate-600">
                                  {c.originCourtCode
                                    ? `${c.originCourtCode} → ${c.courtCode}`
                                    : c.courtCode}
                                </span>
                                {c.status !== 'Encerrado' && !c.actionType?.trim() && (
                                  <span className="ml-1.5 text-[11px] font-medium text-amber-700">
                                    · Sem ação
                                  </span>
                                )}
                              </p>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-xs font-mono text-slate-500 tabular-nums truncate max-w-[220px]">
                                  {c.processNumber ||
                                    (c.status === 'Inicial' ? 'Inicial · sem CNJ' : 'Sem número CNJ')}
                                </span>
                                {c.processNumber && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleCopyProcessNumber(c.id, c.processNumber);
                                    }}
                                    title="Copiar número do processo"
                                    aria-label="Copiar número do processo"
                                    className="text-slate-400 hover:text-slate-700 p-0.5 rounded cursor-pointer no-print"
                                  >
                                    {copiedId === c.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                              {c.status}
                            </td>
                            <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                              {st.overdueCount > 0 ? (
                                <span className="font-semibold text-red-700 tabular-nums">
                                  {st.overdueCount} atrasada{st.overdueCount > 1 ? 's' : ''}
                                </span>
                              ) : st.nextDue ? (
                                <span className="font-mono text-slate-700 tabular-nums">
                                  {formatDateBr(st.nextDue)}
                                </span>
                              ) : (
                                <span className="text-slate-500">—</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-xs">
                              {missing.length > 0 ? (
                                <div className="flex items-center gap-1.5 text-red-700">
                                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span className="font-medium leading-tight">
                                    Incompleto ({missing.join(', ')})
                                  </span>
                                </div>
                              ) : (
                                <span className="text-emerald-700 font-medium">Completo</span>
                              )}
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenAudios(c);
                                  }}
                                  title="Abrir áudios deste processo"
                                  aria-label={`Áudios de ${c.clientName}`}
                                  className="min-h-[32px] inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-800 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer no-print"
                                >
                                  <Mic className="w-3.5 h-3.5 shrink-0" />
                                  <span className="font-mono tabular-nums">
                                    ({audioCountByCase.get(c.id) ?? 0})
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenDocuments(c);
                                  }}
                                  title="Abrir anexos vindos da Biblioteca"
                                  aria-label={`Anexos da biblioteca de ${c.clientName}`}
                                  className={`min-h-[32px] inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer no-print ${
                                    (docCountByCase.get(c.id) ?? 0) > 0
                                      ? 'bg-blue-50 hover:bg-blue-100 text-blue-800'
                                      : 'bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-800'
                                  }`}
                                >
                                  <Paperclip className="w-3.5 h-3.5 shrink-0" />
                                  <span className="font-mono tabular-nums">
                                    ({docCountByCase.get(c.id) ?? 0})
                                  </span>
                                </button>
                                {waUrl && (
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    title={`Abrir WhatsApp (${waPhone})`}
                                    aria-label={`Conversar com ${c.clientName} no WhatsApp`}
                                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center bg-emerald-50 text-emerald-600 hover:bg-emerald-600 hover:text-white transition-colors shrink-0 no-print"
                                  >
                                    <WhatsAppIcon className="w-4 h-4" />
                                  </a>
                                )}
                                {c.status !== 'Encerrado' && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onEditCase(c);
                                    }}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer no-print"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                    {missing.length > 0 ? 'Completar' : 'Editar'}
                                  </button>
                                )}
                                {link && (
                                  <a
                                    href={link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                                  >
                                    Autos
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}
                              </div>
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
                    const missing = missingByCase.get(c.id) ?? [];
                    const link = safeExternalUrl(c.processUrl);
                    const waPhone = getWhatsappPhone(c);
                    const waUrl = buildWhatsAppUrl(
                      waPhone,
                      `Olá ${c.clientName}, aqui é do escritório jurídico referente ao seu processo${c.processNumber ? ` ${c.processNumber}` : ''}.`,
                    );
                    return (
                      <div
                        key={c.id}
                        onClick={() => onSelectCase(c)}
                        className="p-4 active:bg-slate-50 space-y-2 cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 text-base truncate">
                              {c.clientName}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {c.causeType} ·{' '}
                              {c.originCourtCode
                                ? `${c.originCourtCode} → ${c.courtCode}`
                                : c.courtCode}{' '}
                              · {c.status}
                              {c.status !== 'Encerrado' && !c.actionType?.trim() && (
                                <span className="text-amber-700 font-medium"> · Sem ação</span>
                              )}
                            </p>
                          </div>
                          {st.overdueCount > 0 ? (
                            <span className="text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
                              {st.overdueCount} atrasada{st.overdueCount > 1 ? 's' : ''}
                            </span>
                          ) : st.nextDue ? (
                            <span className="font-mono text-xs text-slate-600 tabular-nums shrink-0">
                              {formatDateBr(st.nextDue)}
                            </span>
                          ) : null}
                        </div>

                        <div className="text-xs font-mono text-slate-500 tabular-nums space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{c.clientCpf || 'CPF pendente'}</span>
                            {waPhone && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{waPhone}</span>
                              </>
                            )}
                          </div>
                          {c.processNumber && (
                            <p className="break-all text-slate-600">{c.processNumber}</p>
                          )}
                        </div>

                        {missing.length > 0 && (
                          <div className="flex items-start gap-1.5 text-xs font-medium text-red-700 leading-snug">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span className="break-words">
                              Cadastro incompleto: falta {missing.join(', ')}
                            </span>
                          </div>
                        )}

                        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100 text-xs no-print">
                          {c.status !== 'Encerrado' ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditCase(c);
                              }}
                              className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-semibold whitespace-nowrap cursor-pointer ${
                                missing.length > 0
                                  ? 'bg-red-50 border-red-200 text-red-800'
                                  : 'bg-white border-slate-200 text-slate-700'
                              }`}
                            >
                              <Pencil className="w-3.5 h-3.5 shrink-0" />
                              {missing.length > 0 ? 'Completar' : 'Editar'}
                            </button>
                          ) : (
                            <span className="min-h-[38px] inline-flex items-center justify-center px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-400">
                              Encerrado
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenAudios(c);
                            }}
                            aria-label={`Áudios de ${c.clientName}`}
                            className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 font-medium text-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            <Mic className="w-3.5 h-3.5 shrink-0" />
                            <span className="tabular-nums">
                              Áudios ({audioCountByCase.get(c.id) ?? 0})
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenDocuments(c);
                            }}
                            aria-label={`Anexos da biblioteca de ${c.clientName}`}
                            className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-medium whitespace-nowrap cursor-pointer ${
                              (docCountByCase.get(c.id) ?? 0) > 0
                                ? 'bg-blue-50 border-blue-200 text-blue-800'
                                : 'bg-slate-50 border-slate-200 text-slate-800'
                            }`}
                          >
                            <Paperclip className="w-3.5 h-3.5 shrink-0" />
                            <span className="tabular-nums">
                              Anexos ({docCountByCase.get(c.id) ?? 0})
                            </span>
                          </button>

                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`Conversar com ${c.clientName} no WhatsApp`}
                              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 font-semibold text-emerald-700 whitespace-nowrap"
                            >
                              <WhatsAppIcon className="w-4 h-4 text-emerald-600 shrink-0" />
                              WhatsApp
                            </a>
                          )}

                          {link && (
                            <a
                              href={link}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-50 border border-blue-200 font-semibold text-blue-700 whitespace-nowrap"
                            >
                              Abrir autos
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            </a>
                          )}

                          {c.processNumber && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCopyProcessNumber(c.id, c.processNumber);
                              }}
                              className="min-h-[38px] col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 font-medium text-slate-600 whitespace-nowrap cursor-pointer"
                            >
                              {copiedId === c.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  CNJ copiado
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 shrink-0" />
                                  Copiar CNJ
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
