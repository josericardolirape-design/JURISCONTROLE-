import { useMemo, useState } from 'react';
import {
  BellRing,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Users,
  Wallet,
} from 'lucide-react';
import {
  buildWhatsAppUrl,
  classifyAlert,
  formatCurrency,
  formatDateBr,
  getAlertMeta,
  getSplitBreakdown,
  getWhatsappPhone,
} from '../lib/legalUtils';
import { formatReceiptNumber } from '../lib/receiptGenerator';
import type { Installment, LegalCase } from '../types/legal';
import { WhatsAppIcon } from './WhatsAppIcon';

type FinanceTab = 'resumo' | 'atencao' | 'rateio' | 'parcelas';
type ParcelasFilter = 'abertas' | 'vencidas' | 'proximas' | 'rateadas' | 'pagas';

interface FinanceViewProps {
  cases: LegalCase[];
  installments: Installment[];
  alertDaysAhead: number;
  onNewCase: () => void;
  onSelectCase: (legalCase: LegalCase) => void;
  onTogglePaid: (inst: Installment, nextPaid: boolean) => void;
  onOpenScanner: () => void;
  onOpenColleaguesModal: () => void;
  onOpenAlertPopup: () => void;
  onOpenReceipt: (inst: Installment) => void;
}

interface RecipientRow {
  key: string;
  name: string;
  oabNumber: string;
  isOwner: boolean;
  received: number;
  pending: number;
  total: number;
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
  onNewCase,
  onSelectCase,
  onTogglePaid,
  onOpenScanner,
  onOpenColleaguesModal,
  onOpenAlertPopup,
  onOpenReceipt,
}: FinanceViewProps) {
  const [tab, setTab] = useState<FinanceTab>('resumo');
  const [parcelasFilter, setParcelasFilter] = useState<ParcelasFilter>('abertas');
  const [search, setSearch] = useState('');
  const [expandedRecipient, setExpandedRecipient] = useState<string | null>(null);
  const [expandedMonth, setExpandedMonth] = useState<string | null>(null);

  const currentMonthKey = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const caseById = useMemo(() => {
    const map = new Map<string, LegalCase>();
    cases.forEach((c) => map.set(c.id, c));
    return map;
  }, [cases]);

  // Números diretos para advogado (apenas 3 objetivos!)
  const summary = useMemo(() => {
    let totalReceived = 0;
    let totalPending = 0;
    let openCount = 0;
    let paidCount = 0;
    let overdueAmount = 0;
    let overdueCount = 0;
    let soonCount = 0;

    const urgent: Installment[] = [];

    for (const inst of installments) {
      const level = classifyAlert(inst, alertDaysAhead);
      if (level === 'paga') {
        totalReceived += inst.amount;
        paidCount += 1;
      } else {
        totalPending += inst.amount;
        openCount += 1;
        if (level === 'vencida') {
          overdueAmount += inst.amount;
          overdueCount += 1;
          urgent.push(inst);
        } else if (level === 'hoje' || level === 'proxima') {
          soonCount += 1;
          urgent.push(inst);
        }
      }
    }

    urgent.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    return {
      totalReceived,
      totalPending,
      openCount,
      paidCount,
      overdueAmount,
      overdueCount,
      soonCount,
      urgent,
    };
  }, [installments, alertDaysAhead]);

  // Quem e quanto vai receber (Escritório + colegas)
  const recipientReport = useMemo<RecipientRow[]>(() => {
    const owner: RecipientRow = {
      key: '__owner__',
      name: 'Seu escritório',
      oabNumber: '',
      isOwner: true,
      received: 0,
      pending: 0,
      total: 0,
      entries: [],
    };
    const map = new Map<string, RecipientRow>();

    for (const inst of installments) {
      const hasSplit = Boolean(inst.isSplit && inst.splits && inst.splits.length > 0);
      const bd = getSplitBreakdown(inst.amount, hasSplit ? inst.splits : []);

      owner.total += bd.lawyerAmount;
      if (inst.paid) owner.received += bd.lawyerAmount;
      else owner.pending += bd.lawyerAmount;
      if (bd.lawyerAmount > 0) {
        owner.entries.push({
          instId: inst.id,
          caseId: inst.caseId,
          clientName: inst.clientName,
          label: inst.label,
          dueDate: inst.dueDate,
          paid: inst.paid,
          percentage: bd.lawyerPct,
          amount: bd.lawyerAmount,
        });
      }

      if (hasSplit && inst.splits) {
        for (const sp of inst.splits) {
          const share = Number(((inst.amount * (sp.percentage || 0)) / 100).toFixed(2));
          if (share <= 0 && !sp.percentage) continue;
          const key = sp.colleagueId || `${sp.name.toLowerCase()}|${sp.oabNumber.toLowerCase()}`;
          let row = map.get(key);
          if (!row) {
            row = {
              key,
              name: sp.name,
              oabNumber: sp.oabNumber,
              isOwner: false,
              received: 0,
              pending: 0,
              total: 0,
              entries: [],
            };
            map.set(key, row);
          }
          row.total += share;
          if (inst.paid) row.received += share;
          else row.pending += share;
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

    const cols = Array.from(map.values()).sort((a, b) => b.pending - a.pending || b.total - a.total);
    for (const r of [owner, ...cols]) {
      r.entries.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    }
    return [owner, ...cols];
  }, [installments]);

  const colleaguesPendingTotal = useMemo(
    () => recipientReport.filter((r) => !r.isOwner).reduce((s, r) => s + r.pending, 0),
    [recipientReport],
  );

  // Próximos meses bem objetivo (apenas meses com valor)
  const monthBuckets = useMemo(() => {
    const map = new Map<string, { key: string; label: string; received: number; pending: number; items: Installment[] }>();
    for (const inst of installments) {
      const key = inst.dueDate.slice(0, 7);
      let b = map.get(key);
      if (!b) {
        b = { key, label: formatMonthLabel(key), received: 0, pending: 0, items: [] };
        map.set(key, b);
      }
      b.items.push(inst);
      if (inst.paid) b.received += inst.amount;
      else b.pending += inst.amount;
    }
    return Array.from(map.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .filter((b) => b.pending > 0 || b.key >= currentMonthKey)
      .slice(0, 6);
  }, [installments, currentMonthKey]);

  const filteredParcelas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return installments
      .filter((inst) => {
        const level = classifyAlert(inst, alertDaysAhead);
        if (parcelasFilter === 'abertas' && level === 'paga') return false;
        if (parcelasFilter === 'vencidas' && level !== 'vencida') return false;
        if (parcelasFilter === 'proximas' && !(level === 'hoje' || level === 'proxima')) return false;
        if (parcelasFilter === 'rateadas' && !(inst.isSplit && inst.splits && inst.splits.length > 0)) return false;
        if (parcelasFilter === 'pagas' && level !== 'paga') return false;
        if (!q) return true;
        return (
          inst.clientName.toLowerCase().includes(q) ||
          inst.label.toLowerCase().includes(q) ||
          (inst.processNumber || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        parcelasFilter === 'pagas'
          ? (b.paidAt || b.dueDate).localeCompare(a.paidAt || a.dueDate)
          : a.dueDate.localeCompare(b.dueDate),
      );
  }, [installments, alertDaysAhead, parcelasFilter, search]);

  function renderInstallmentRow(inst: Installment, compact = false) {
    const level = classifyAlert(inst, alertDaysAhead);
    const meta = getAlertMeta(level, inst.dueDate);
    const parent = caseById.get(inst.caseId);
    const phone = parent ? getWhatsappPhone(parent) : '';
    const waUrl = buildWhatsAppUrl(
      phone,
      `Olá ${inst.clientName}, tudo bem? Passando para lembrar de "${inst.label}" (${formatCurrency(inst.amount)}, vencimento ${formatDateBr(inst.dueDate)}).`,
    );
    const hasSplit = Boolean(inst.isSplit && inst.splits && inst.splits.length > 0);
    const bd = hasSplit ? getSplitBreakdown(inst.amount, inst.splits) : null;

    return (
      <div
        key={inst.id}
        className={`px-4 sm:px-6 ${compact ? 'py-3' : 'py-3.5'} flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          level === 'vencida' ? 'bg-red-50/35' : level === 'hoje' ? 'bg-amber-50/35' : ''
        }`}
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <button
              type="button"
              onClick={() => parent && onSelectCase(parent)}
              className="text-sm sm:text-base font-semibold text-slate-900 hover:text-blue-700 text-left cursor-pointer"
            >
              {inst.clientName}
            </button>
            <span className="text-xs text-slate-500">· {inst.label}</span>
          </div>
          <p className="text-xs text-slate-500 tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="font-mono">{formatDateBr(inst.dueDate)}</span>
            <span aria-hidden="true">·</span>
            <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
            {phone && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{phone}</span>
              </>
            )}
            {inst.paid && inst.receiptNumber && inst.receiptNumber > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-blue-700">
                  Recibo {formatReceiptNumber(inst.receiptNumber, inst.receiptIssuedAt || inst.paidAt)}
                </span>
              </>
            )}
            {inst.paid && inst.paymentMethod && (
              <>
                <span aria-hidden="true">·</span>
                <span>{inst.paymentMethod}</span>
              </>
            )}
          </p>
          {hasSplit && inst.splits && bd && (
            <p className="text-[11px] text-slate-600 tabular-nums">
              Rateio: {inst.splits.map((s) => `${s.name} ${s.percentage}%`).join(', ')} · Escritório{' '}
              <span className="font-mono font-semibold text-slate-800">
                {formatCurrency(bd.lawyerAmount)}
              </span>
            </p>
          )}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
          <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
            {formatCurrency(inst.amount)}
          </span>
          {waUrl && !inst.paid && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={`Cobrar no WhatsApp (${phone})`}
              aria-label={`Conversar com ${inst.clientName} no WhatsApp`}
              className="w-9 h-9 rounded-xl inline-flex items-center justify-center bg-emerald-50 text-emerald-600 hover:bg-emerald-600 hover:text-white transition-colors shrink-0 no-print"
            >
              <WhatsAppIcon className="w-4 h-4" />
            </a>
          )}
          {inst.paid ? (
            <div className="flex items-center gap-1.5 shrink-0 no-print">
              <button
                type="button"
                onClick={() => onOpenReceipt(inst)}
                title={
                  inst.receiptNumber
                    ? `Abrir recibo nº ${formatReceiptNumber(inst.receiptNumber, inst.receiptIssuedAt || inst.paidAt)}`
                    : 'Emitir recibo de pagamento'
                }
                className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5 shrink-0" />
                {inst.receiptNumber
                  ? `Recibo #${String(inst.receiptNumber).padStart(4, '0')}`
                  : 'Recibo'}
              </button>
              <button
                type="button"
                onClick={() => onTogglePaid(inst, false)}
                className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reabrir
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onTogglePaid(inst, true)}
              className="btn-emerald-3d min-h-[36px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer no-print"
            >
              Recebido
            </button>
          )}
        </div>
      </div>
    );
  }

  if (cases.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-12 text-center max-w-xl mx-auto mt-6">
        <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600">
          <Wallet className="w-6 h-6" />
        </div>
        <h2 className="mt-4 font-display text-xl font-bold text-slate-900">
          Sem valores lançados ainda
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Cadastre um processo com honorários ou sinal para acompanhar recebimentos, alertas de vencimento e rateios com colegas de forma simples.
        </p>
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={onNewCase}
            className="btn-primary-3d w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Novo processo
          </button>
          <button
            type="button"
            onClick={onOpenScanner}
            className="btn-soft-3d w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium cursor-pointer"
          >
            <Camera className="w-4 h-4 text-blue-700" />
            Digitalizar docs
          </button>
        </div>
      </div>
    );
  }

  const navTabs: Array<{ id: FinanceTab; label: string; count?: number; urgent?: boolean }> = [
    { id: 'resumo', label: 'Resumo' },
    { id: 'atencao', label: 'Atenção imediata', count: summary.urgent.length, urgent: summary.overdueCount > 0 },
    { id: 'rateio', label: 'Rateio colegas', count: recipientReport.length > 1 ? recipientReport.length - 1 : undefined },
    { id: 'parcelas', label: 'Todas parcelas' },
  ];

  return (
    <div className="space-y-5">
      {/* Cabeçalho PDF */}
      <div className="print-only border-b border-slate-300 pb-3 mb-4">
        <h2 className="text-xl font-bold text-slate-900">
          JurisControle — Resumo Financeiro e Rateio
        </h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Gerado em {new Date().toLocaleDateString('pt-BR')} · {cases.length} processos
        </p>
      </div>

      {/* 3 números claros e diretos (sem excesso de informação) */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 print-card">
          <p className="text-xs font-medium text-slate-500">Falta receber</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {formatCurrency(summary.totalPending)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.openCount} {summary.openCount === 1 ? 'parcela em aberto' : 'parcelas em aberto'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 print-card">
          <p className="text-xs font-medium text-slate-500">Já recebido</p>
          <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums">
            {formatCurrency(summary.totalReceived)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.paidCount} {summary.paidCount === 1 ? 'pagamento confirmado' : 'pagamentos confirmados'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => (summary.urgent.length > 0 ? onOpenAlertPopup() : setTab('atencao'))}
          className={`text-left rounded-2xl p-4 sm:p-5 border transition-colors cursor-pointer print-card ${
            summary.overdueCount > 0
              ? 'bg-red-50/50 border-red-200 hover:bg-red-50'
              : summary.soonCount > 0
                ? 'bg-amber-50/50 border-amber-200 hover:bg-amber-50'
                : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs font-medium text-slate-600">
            {summary.urgent.length > 0 ? 'Precisa de atenção agora' : 'Vencimentos'}
          </p>
          <p
            className={`mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums ${
              summary.overdueCount > 0
                ? 'text-red-700'
                : summary.soonCount > 0
                  ? 'text-amber-700'
                  : 'text-emerald-700'
            }`}
          >
            {summary.overdueAmount > 0
              ? formatCurrency(summary.overdueAmount)
              : summary.urgent.length > 0
                ? `${summary.urgent.length} próx.`
                : 'Tudo em dia'}
          </p>
          <p className="mt-1 text-xs text-slate-600 tabular-nums">
            {summary.urgent.length > 0
              ? `${summary.overdueCount} vencida(s) · ${summary.soonCount} próx. ${alertDaysAhead}d · ver alerta`
              : 'Nenhuma parcela atrasada'}
          </p>
        </button>
      </section>

      {/* Navegação interna simples + ações do departamento */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl w-full lg:w-auto">
          {navTabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === item.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
              {typeof item.count === 'number' && (
                <span
                  className={`font-mono ml-1.5 tabular-nums ${
                    item.urgent ? 'text-red-700' : 'opacity-70'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {summary.urgent.length > 0 && (
            <button
              type="button"
              onClick={onOpenAlertPopup}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 border border-red-200 text-red-800 hover:bg-red-100 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5" />
              Alertas ({summary.urgent.length})
            </button>
          )}
          <button
            type="button"
            onClick={onOpenColleaguesModal}
            className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-blue-700" />
            Colegas / rateio
          </button>
          <button
            type="button"
            onClick={onOpenScanner}
            className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-blue-700" />
            Digitalizar
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            PDF
          </button>
        </div>
      </div>

      {/* ===================== ABA: RESUMO (DIRETO AO PONTO) ===================== */}
      {tab === 'resumo' && (
        <div className="space-y-5">
          {/* Bloco 1: Para cobrar agora (Atenção imediata) */}
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden print-card">
            <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Para cobrar agora
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Parcelas vencidas ou vencendo nos próximos {alertDaysAhead} dias
                </p>
              </div>
              {summary.urgent.length > 5 && (
                <button
                  type="button"
                  onClick={() => setTab('atencao')}
                  className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer no-print"
                >
                  Ver todas ({summary.urgent.length})
                </button>
              )}
            </div>

            {summary.urgent.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                <p className="text-sm font-semibold text-slate-900">Nenhum vencimento urgente</p>
                <p className="text-xs text-slate-500">
                  Tudo tranquilo para os próximos {alertDaysAhead} dias.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {summary.urgent.slice(0, 6).map((inst) => renderInstallmentRow(inst))}
              </div>
            )}
          </section>

          {/* Bloco 2: Previsão simples dos próximos meses */}
          {monthBuckets.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden print-card">
              <div className="px-4 sm:px-6 py-4 border-b border-slate-100">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Próximos meses
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Toque em um mês se quiser ver quem paga
                </p>
              </div>

              <div className="divide-y divide-slate-100">
                {monthBuckets.map((b) => {
                  const isOpen = expandedMonth === b.key;
                  return (
                    <div key={b.key}>
                      <button
                        type="button"
                        onClick={() => setExpandedMonth(isOpen ? null : b.key)}
                        className={`w-full px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          isOpen ? 'bg-slate-50/80' : 'hover:bg-slate-50/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 no-print" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 no-print" />
                          )}
                          <span className="text-sm font-semibold text-slate-900">{b.label}</span>
                          {b.key === currentMonthKey && (
                            <span className="text-xs font-medium text-blue-700">· mês atual</span>
                          )}
                        </div>
                        <div className="flex items-center gap-4 text-xs sm:text-sm font-mono tabular-nums shrink-0">
                          {b.received > 0 && (
                            <span className="hidden sm:inline text-emerald-700">
                              Rec. {formatCurrency(b.received)}
                            </span>
                          )}
                          <span className="font-bold text-slate-900">
                            {formatCurrency(b.pending)}
                          </span>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="bg-slate-50/40 border-t border-slate-100 divide-y divide-slate-100">
                          {b.items
                            .sort((x, y) => x.dueDate.localeCompare(y.dueDate))
                            .map((inst) => renderInstallmentRow(inst, true))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Bloco 3: Atalho rápido de rateio */}
          {recipientReport.length > 1 && (
            <button
              type="button"
              onClick={() => setTab('rateio')}
              className="w-full text-left bg-white border border-slate-200 hover:border-blue-300 rounded-2xl px-5 py-4 flex items-center justify-between gap-3 transition-colors cursor-pointer no-print"
            >
              <div>
                <p className="text-sm font-bold text-slate-900">
                  Repasse a colegas ({recipientReport.length - 1})
                </p>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  A repassar:{' '}
                  <strong className="font-mono text-slate-800">
                    {formatCurrency(colleaguesPendingTotal)}
                  </strong>
                </p>
              </div>
              <span className="text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0">
                Ver quem recebe →
              </span>
            </button>
          )}
        </div>
      )}

      {/* ===================== ABA: ATENÇÃO IMEDIATA ===================== */}
      {tab === 'atencao' && (
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden print-card">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Atenção imediata ({summary.urgent.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Parcelas vencidas, vencendo hoje ou nos próximos {alertDaysAhead} dias
              </p>
            </div>
            {summary.urgent.length > 0 && (
              <button
                type="button"
                onClick={onOpenAlertPopup}
                className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 cursor-pointer no-print"
              >
                <BellRing className="w-3.5 h-3.5" />
                Abrir pop-up de alerta
              </button>
            )}
          </div>

          {summary.urgent.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">Tudo em dia</p>
              <p className="text-xs text-slate-500">
                Nenhuma parcela vencida ou próxima do vencimento.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary.urgent.map((inst) => renderInstallmentRow(inst))}
            </div>
          )}
        </section>
      )}

      {/* ===================== ABA: RATEIO (QUEM E QUANTO RECEBE) ===================== */}
      {tab === 'rateio' && (
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden print-card">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Quem vai receber e quanto
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Clique em um nome para ver as parcelas ou vincule um novo rateio buscando o cliente
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenColleaguesModal}
              className="btn-primary-3d min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer no-print"
            >
              <Plus className="w-3.5 h-3.5" />
              Vincular rateio / colega
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {recipientReport.map((row) => {
              const isOpen = expandedRecipient === row.key;
              return (
                <div key={row.key}>
                  <button
                    type="button"
                    onClick={() => setExpandedRecipient(isOpen ? null : row.key)}
                    className={`w-full text-left px-4 sm:px-6 py-4 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isOpen ? 'bg-slate-50/80' : 'hover:bg-slate-50/50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 no-print" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 no-print" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm sm:text-base font-bold text-slate-900 truncate">
                          {row.name}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {row.oabNumber ? `OAB ${row.oabNumber} · ` : ''}
                          <span className="text-emerald-700 font-medium">
                            Já recebeu {formatCurrency(row.received)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <p className="font-mono text-base sm:text-lg font-bold text-slate-900">
                        {formatCurrency(row.pending)}
                      </p>
                      <p className="text-[11px] text-slate-500">a receber</p>
                    </div>
                  </button>

                  {isOpen && row.entries.length > 0 && (
                    <div className="bg-slate-50/40 border-t border-slate-100 divide-y divide-slate-100">
                      {row.entries.map((entry) => {
                        const parent = caseById.get(entry.caseId);
                        return (
                          <div
                            key={`${row.key}-${entry.instId}`}
                            className="px-4 sm:px-6 pl-6 sm:pl-12 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => parent && onSelectCase(parent)}
                                className="font-semibold text-slate-900 hover:text-blue-700 cursor-pointer"
                              >
                                {entry.clientName}
                              </button>
                              <span className="text-slate-500 mx-1.5">· {entry.label}</span>
                              <span className="font-mono text-slate-500 tabular-nums">
                                · {formatDateBr(entry.dueDate)}
                              </span>
                              <span className={entry.paid ? 'text-emerald-700 font-medium ml-1.5' : 'text-slate-600 ml-1.5'}>
                                · {entry.paid ? 'Pago' : 'Aberto'}
                              </span>
                            </div>
                            <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                              {entry.percentage}% · {formatCurrency(entry.amount)}
                            </span>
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
      )}

      {/* ===================== ABA: TODAS AS PARCELAS ===================== */}
      {tab === 'parcelas' && (
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 no-print">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl w-full sm:w-auto">
              {(
                [
                  ['abertas', 'Em aberto'],
                  ['vencidas', 'Vencidas'],
                  ['proximas', `Próx. ${alertDaysAhead}d`],
                  ['rateadas', 'Com rateio'],
                  ['pagas', 'Pagas'],
                ] as Array<[ParcelasFilter, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setParcelasFilter(id)}
                  className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    parcelasFilter === id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar cliente ou parcela..."
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
            {filteredParcelas.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Nenhuma parcela encontrada neste filtro.
              </div>
            ) : (
              filteredParcelas.map((inst) => renderInstallmentRow(inst))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
