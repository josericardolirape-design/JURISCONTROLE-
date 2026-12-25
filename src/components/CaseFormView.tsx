import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
  Save,
  Users,
} from 'lucide-react';
import {
  addMonthsIso,
  buildInstallmentSchedule,
  COURT_OPTIONS,
  formatCnjNumber,
  formatCpf,
  formatCurrency,
  formatPhone,
  generateProcessUrl,
  getSplitBreakdown,
  getTodayIso,
  inferCourtFromCnj,
  isValidCpf,
  parseCurrencyInput,
  safeExternalUrl,
} from '../lib/legalUtils';
import {
  CASE_STATUSES,
  CAUSE_TYPES,
  SCHEDULE_INTERVALS,
  SCHEMA_LIMITS,
  type CaseFormDraft,
  type CaseStatus,
  type CauseType,
  type Colleague,
  type CustomInstallmentDraft,
  type Installment,
  type InstallmentSplit,
  type LegalCase,
  type ScheduleInterval,
} from '../types/legal';
import { SplitEditor } from './SplitEditor';

interface CaseFormViewProps {
  defaultCourt: string;
  colleagues: Colleague[];
  editingCase: LegalCase | null;
  editingInstallments: Installment[];
  saving: boolean;
  onCancel: () => void;
  onOpenColleaguesModal: () => void;
  onSubmit: (
    draft: CaseFormDraft,
    regenerateSchedule: boolean,
    customSchedule: CustomInstallmentDraft[],
  ) => Promise<void>;
}

function makeInitialDraft(
  defaultCourt: string,
  editingCase: LegalCase | null,
  editingInstallments: Installment[],
): CaseFormDraft {
  const today = getTodayIso();
  if (editingCase) {
    const firstParc = editingInstallments
      .filter((i) => i.kind === 'parcela')
      .sort((a, b) => a.number - b.number)[0];
    return {
      clientName: editingCase.clientName,
      clientCpf: editingCase.clientCpf,
      clientAddress: editingCase.clientAddress,
      clientPhone: editingCase.clientPhone,
      causeType: editingCase.causeType,
      processNumber: editingCase.processNumber,
      courtCode: editingCase.courtCode || defaultCourt || 'TJSP',
      processUrl: editingCase.processUrl,
      customUrlLocked: Boolean(editingCase.processUrl),
      caseValue: editingCase.caseValue,
      feeTotal: editingCase.feeTotal,
      downPayment: editingCase.downPayment,
      downPaymentDate: editingCase.downPaymentDate || today,
      downPaymentPaid: editingCase.downPaymentPaid,
      installmentCount: editingCase.installmentCount,
      firstInstallmentDate: firstParc?.dueDate || addMonthsIso(today, 1),
      scheduleInterval: 'mensal',
      status: editingCase.status,
      notes: editingCase.notes,
    };
  }

  const court = defaultCourt || 'TJSP';
  return {
    clientName: '',
    clientCpf: '',
    clientAddress: '',
    clientPhone: '',
    causeType: 'Cível',
    processNumber: '',
    courtCode: court,
    processUrl: generateProcessUrl(court, ''),
    customUrlLocked: false,
    caseValue: 0,
    feeTotal: 0,
    downPayment: 0,
    downPaymentDate: today,
    downPaymentPaid: true,
    installmentCount: 6,
    firstInstallmentDate: addMonthsIso(today, 1),
    scheduleInterval: 'mensal',
    status: 'Em andamento',
    notes: '',
  };
}

function itemKey(item: Pick<CustomInstallmentDraft, 'kind' | 'number'>): string {
  return `${item.kind}-${item.number}`;
}

export function CaseFormView({
  defaultCourt,
  colleagues,
  editingCase,
  editingInstallments,
  saving,
  onCancel,
  onOpenColleaguesModal,
  onSubmit,
}: CaseFormViewProps) {
  const [draft, setDraft] = useState<CaseFormDraft>(() =>
    makeInitialDraft(defaultCourt, editingCase, editingInstallments),
  );
  const [regenerateSchedule, setRegenerateSchedule] = useState(!editingCase);
  const [error, setError] = useState<string | null>(null);

  // Ajustes individuais por parcela (datas personalizadas e rateio)
  const [customDates, setCustomDates] = useState<Record<string, string>>({});
  const [customSplits, setCustomSplits] = useState<
    Record<string, { isSplit: boolean; splits: InstallmentSplit[] }>
  >({});
  const [expandedSplitKey, setExpandedSplitKey] = useState<string | null>(null);

  // Rateio padrão para aplicar a todas as parcelas em 1 clique
  const [defaultSplitEnabled, setDefaultSplitEnabled] = useState(false);
  const [defaultSplits, setDefaultSplits] = useState<InstallmentSplit[]>([]);

  useEffect(() => {
    setDraft(makeInitialDraft(defaultCourt, editingCase, editingInstallments));
    setRegenerateSchedule(!editingCase);
    setError(null);
    setCustomDates({});
    setCustomSplits({});
    setExpandedSplitKey(null);
    setDefaultSplitEnabled(false);
    setDefaultSplits([]);
  }, [defaultCourt, editingCase, editingInstallments]);

  const baseSchedule = useMemo(
    () =>
      buildInstallmentSchedule({
        feeTotal: draft.feeTotal,
        downPayment: draft.downPayment,
        downPaymentDate: draft.downPaymentDate,
        downPaymentPaid: draft.downPaymentPaid,
        installmentCount: draft.installmentCount,
        firstInstallmentDate: draft.firstInstallmentDate,
        scheduleInterval: draft.scheduleInterval,
      }),
    [
      draft.feeTotal,
      draft.downPayment,
      draft.downPaymentDate,
      draft.downPaymentPaid,
      draft.installmentCount,
      draft.firstInstallmentDate,
      draft.scheduleInterval,
    ],
  );

  const mergedSchedule = useMemo<CustomInstallmentDraft[]>(() => {
    return baseSchedule.map((item) => {
      const k = itemKey(item);
      const splitInfo = customSplits[k];
      return {
        ...item,
        dueDate: customDates[k] || item.dueDate,
        isSplit: splitInfo ? splitInfo.isSplit : false,
        splits: splitInfo ? splitInfo.splits : [],
      };
    });
  }, [baseSchedule, customDates, customSplits]);

  const previewTotal = useMemo(
    () => mergedSchedule.reduce((s, item) => s + item.amount, 0),
    [mergedSchedule],
  );

  const hasCustomDates = Object.keys(customDates).length > 0;

  const cpfDigits = draft.clientCpf.replace(/\D/g, '');
  const cpfValid = cpfDigits.length === 11 && isValidCpf(draft.clientCpf);
  const externalPreview = safeExternalUrl(draft.processUrl);

  function updateField<K extends keyof CaseFormDraft>(key: K, value: CaseFormDraft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function handleProcessNumberChange(raw: string) {
    const formatted = formatCnjNumber(raw);
    const inferred = inferCourtFromCnj(formatted);
    setDraft((prev) => {
      const nextCourt = inferred || prev.courtCode;
      const nextUrl = prev.customUrlLocked ? prev.processUrl : generateProcessUrl(nextCourt, formatted);
      return {
        ...prev,
        processNumber: formatted,
        courtCode: nextCourt,
        processUrl: nextUrl,
      };
    });
  }

  function handleCourtChange(nextCourt: string) {
    setDraft((prev) => ({
      ...prev,
      courtCode: nextCourt,
      processUrl: prev.customUrlLocked ? prev.processUrl : generateProcessUrl(nextCourt, prev.processNumber),
    }));
  }

  function handleRegenerateUrl() {
    setDraft((prev) => ({
      ...prev,
      customUrlLocked: false,
      processUrl: generateProcessUrl(prev.courtCode, prev.processNumber),
    }));
  }

  function applyDefaultSplitToAll() {
    const next: Record<string, { isSplit: boolean; splits: InstallmentSplit[] }> = {};
    for (const item of baseSchedule) {
      next[itemKey(item)] = {
        isSplit: defaultSplitEnabled && defaultSplits.length > 0,
        splits: defaultSplitEnabled ? defaultSplits.map((s) => ({ ...s })) : [],
      };
    }
    setCustomSplits(next);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (draft.clientName.trim().length < SCHEMA_LIMITS.MIN_CLIENT_NAME) {
      setError('Informe o nome completo do cliente.');
      return;
    }
    if (!SCHEMA_LIMITS.CPF_PATTERN.test(draft.clientCpf.trim())) {
      setError('Informe o CPF completo no formato 000.000.000-00.');
      return;
    }
    if (!isValidCpf(draft.clientCpf)) {
      setError('O CPF digitado não é válido. Confira os dígitos verificadores.');
      return;
    }
    if (draft.clientAddress.trim().length < SCHEMA_LIMITS.MIN_ADDRESS) {
      setError('Informe o endereço completo do cliente.');
      return;
    }
    if (draft.processUrl.trim() && !SCHEMA_LIMITS.URL_PATTERN.test(draft.processUrl.trim())) {
      setError('O link do processo deve começar com https:// ou http://.');
      return;
    }
    if (draft.downPayment > draft.feeTotal && draft.feeTotal > 0) {
      setError('O sinal não pode ser maior que o valor total dos honorários.');
      return;
    }

    // Valida se algum rateio ultrapassa 100%
    if (regenerateSchedule) {
      for (const item of mergedSchedule) {
        if (item.isSplit) {
          const sum = item.splits.reduce((s, r) => s + (r.percentage || 0), 0);
          if (sum > 100) {
            setError(`A soma do rateio em "${item.label}" ultrapassa 100% (${sum}%).`);
            return;
          }
        }
      }
    }

    await onSubmit(draft, regenerateSchedule, mergedSchedule);
  }

  return (
    <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar
        </button>

        <button
          type="submit"
          disabled={saving}
          className="btn-primary-3d min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Salvando...' : editingCase ? 'Salvar alterações' : 'Cadastrar processo'}
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Coluna principal: formulário */}
        <div className="xl:col-span-7 space-y-6">
          {/* 1. Dados do cliente */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              1. Dados do cliente
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nome completo *
                </label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.MAX_CLIENT_NAME}
                  value={draft.clientName}
                  onChange={(e) => updateField('clientName', e.target.value)}
                  placeholder="Ex.: Maria Aparecida da Silva"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">CPF *</label>
                  {cpfDigits.length === 11 && (
                    <span className={`text-[11px] font-medium ${cpfValid ? 'text-emerald-700' : 'text-red-700'}`}>
                      {cpfValid ? 'CPF válido' : 'CPF inválido'}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={draft.clientCpf}
                  onChange={(e) => updateField('clientCpf', formatCpf(e.target.value))}
                  placeholder="000.000.000-00"
                  className={`w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border rounded-lg focus:outline-none focus:ring-1 ${
                    cpfDigits.length === 11 && !cpfValid
                      ? 'border-red-400 focus:border-red-600 focus:ring-red-600'
                      : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Telefone / WhatsApp
                </label>
                <input
                  type="tel"
                  value={draft.clientPhone}
                  onChange={(e) => updateField('clientPhone', formatPhone(e.target.value))}
                  placeholder="(00) 00000-0000"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Endereço completo *
                </label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.MAX_ADDRESS}
                  value={draft.clientAddress}
                  onChange={(e) => updateField('clientAddress', e.target.value)}
                  placeholder="Rua, número, complemento, bairro, cidade - UF, CEP"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
              </div>
            </div>
          </section>

          {/* 2. Processo e link automático */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              2. Causa, processo e link automático
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tipo da causa *
                </label>
                <select
                  value={draft.causeType}
                  onChange={(e) => updateField('causeType', e.target.value as CauseType)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {CAUSE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Status do processo
                </label>
                <select
                  value={draft.status}
                  onChange={(e) => updateField('status', e.target.value as CaseStatus)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {CASE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {draft.status === 'Encerrado' && (
                  <p className="mt-1 text-[11px] text-amber-700">
                    Atenção: após salvar como Encerrado, o registro ficará bloqueado para edição.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Número do processo (CNJ)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={draft.processNumber}
                  onChange={(e) => handleProcessNumberChange(e.target.value)}
                  placeholder="0000000-00.0000.0.00.0000"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tribunal
                </label>
                <select
                  value={draft.courtCode}
                  onChange={(e) => handleCourtChange(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {COURT_OPTIONS.map((court) => (
                    <option key={court.code} value={court.code}>
                      {court.code} ({court.system})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    Link automático para acessar o processo
                  </label>
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={handleRegenerateUrl}
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Regerar link
                    </button>
                    {externalPreview && (
                      <a
                        href={externalPreview}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                      >
                        Testar acesso
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
                <input
                  type="url"
                  maxLength={SCHEMA_LIMITS.MAX_PROCESS_URL}
                  value={draft.processUrl}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      customUrlLocked: true,
                      processUrl: e.target.value,
                    }))
                  }
                  placeholder="https://..."
                  className="w-full min-h-[44px] px-3.5 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Ao digitar o número CNJ, o sistema identifica o tribunal e monta a URL de consulta automaticamente.
                </p>
              </div>
            </div>
          </section>

          {/* 3. Valores, sinal e parcelas */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              3. Valor da causa, sinal e parcelamento
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Valor da causa (R$)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatCurrency(draft.caseValue)}
                  onChange={(e) => updateField('caseValue', parseCurrencyInput(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Total de honorários / contrato (R$)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatCurrency(draft.feeTotal)}
                  onChange={(e) => updateField('feeTotal', parseCurrencyInput(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Valor do sinal / entrada (R$)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatCurrency(draft.downPayment)}
                  onChange={(e) => updateField('downPayment', parseCurrencyInput(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Data do sinal
                </label>
                <input
                  type="date"
                  value={draft.downPaymentDate}
                  onChange={(e) => updateField('downPaymentDate', e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draft.downPaymentPaid}
                    onChange={(e) => updateField('downPaymentPaid', e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  Sinal já foi pago pelo cliente
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Quantidade de parcelas (0 a 60)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={draft.installmentCount}
                  onChange={(e) =>
                    updateField(
                      'installmentCount',
                      Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                    )
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Periodicidade dos vencimentos
                </label>
                <select
                  value={draft.scheduleInterval}
                  onChange={(e) => {
                    updateField('scheduleInterval', e.target.value as ScheduleInterval);
                    setCustomDates({});
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {SCHEDULE_INTERVALS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Vencimento da 1ª parcela
                </label>
                <input
                  type="date"
                  value={draft.firstInstallmentDate}
                  onChange={(e) => {
                    updateField('firstInstallmentDate', e.target.value);
                    setCustomDates({});
                  }}
                  className="w-full sm:max-w-xs min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Você também pode alterar a data de cada parcela individualmente na coluna ao lado (ou depois de salvar).
                </p>
              </div>

              {/* Rateio padrão rápido */}
              {(!editingCase || regenerateSchedule) && (
                <div className="sm:col-span-2 pt-3 border-t border-slate-100 space-y-3">
                  <SplitEditor
                    amount={
                      baseSchedule.find((i) => i.kind === 'parcela')?.amount ??
                      baseSchedule[0]?.amount ??
                      0
                    }
                    isSplit={defaultSplitEnabled}
                    splits={defaultSplits}
                    colleagues={colleagues}
                    onChange={(nextSplit, nextList) => {
                      setDefaultSplitEnabled(nextSplit);
                      setDefaultSplits(nextList);
                    }}
                    onOpenColleaguesModal={onOpenColleaguesModal}
                    checkboxLabel="Definir rateio padrão com colegas (pode personalizar por parcela)"
                  />

                  {defaultSplitEnabled && defaultSplits.length > 0 && baseSchedule.length > 0 && (
                    <button
                      type="button"
                      onClick={applyDefaultSplitToAll}
                      className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-blue-700 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5" />
                      Aplicar este rateio a todas as {baseSchedule.length} parcelas
                    </button>
                  )}
                </div>
              )}

              <div className="sm:col-span-2 pt-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Observações do processo
                </label>
                <textarea
                  rows={3}
                  maxLength={SCHEMA_LIMITS.MAX_NOTES}
                  value={draft.notes}
                  onChange={(e) => updateField('notes', e.target.value)}
                  placeholder="Vara, juiz, datas de audiência ou anotações sobre o acordo de honorários..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {editingCase && (
              <div className="pt-3 border-t border-slate-100">
                <label className="inline-flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={regenerateSchedule}
                    onChange={(e) => setRegenerateSchedule(e.target.checked)}
                    className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>
                    Recriar cronograma de parcelas e sinal com base nos novos valores acima
                    <span className="block text-xs text-slate-500">
                      Desmarque se quiser manter as baixas já registradas nas parcelas existentes.
                    </span>
                  </span>
                </label>
              </div>
            )}
          </section>
        </div>

        {/* Coluna lateral: prévia editável das parcelas (datas + rateio) */}
        <aside className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 xl:sticky xl:top-6">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-blue-700" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Vencimentos e rateio
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {hasCustomDates && (
                <button
                  type="button"
                  onClick={() => setCustomDates({})}
                  className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  Restaurar datas
                </button>
              )}
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {mergedSchedule.length} {mergedSchedule.length === 1 ? 'item' : 'itens'}
              </span>
            </div>
          </div>

          {!regenerateSchedule && editingCase ? (
            <p className="py-6 text-sm text-slate-600">
              As {editingInstallments.length} parcelas atuais serão preservadas sem alterar baixas já feitas. Para ajustar uma data ou rateio específico, abra o processo e clique em <strong>Editar</strong> na parcela desejada.
            </p>
          ) : mergedSchedule.length === 0 ? (
            <p className="py-8 text-sm text-slate-500 text-center">
              Informe o valor total dos honorários, sinal ou número de parcelas para gerar o calendário de pagamentos.
            </p>
          ) : (
            <>
              <div className="max-h-[520px] overflow-y-auto divide-y divide-slate-100 pr-1">
                {mergedSchedule.map((item) => {
                  const k = itemKey(item);
                  const isOpen = expandedSplitKey === k;
                  const breakdown = getSplitBreakdown(item.amount, item.isSplit ? item.splits : []);
                  return (
                    <div key={k} className="py-3 space-y-2.5">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <p className="text-sm font-medium text-slate-900">{item.label}</p>
                            <span
                              className={`text-[11px] font-medium ${
                                item.paid ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              · {item.paid ? 'Pago' : 'A vencer'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="date"
                              value={item.dueDate}
                              onChange={(e) =>
                                setCustomDates((prev) => ({ ...prev, [k]: e.target.value }))
                              }
                              aria-label={`Vencimento de ${item.label}`}
                              className="min-h-[34px] px-2 py-1 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                            />
                            <button
                              type="button"
                              onClick={() => setExpandedSplitKey(isOpen ? null : k)}
                              className={`min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border cursor-pointer transition-colors ${
                                item.isSplit
                                  ? 'bg-blue-50 border-blue-200 text-blue-800'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <Users className="w-3 h-3" />
                              {item.isSplit ? `Rateado ${breakdown.colleaguesPct}%` : 'Rateio'}
                              {isOpen ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        </div>

                        <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums shrink-0 pt-0.5">
                          {formatCurrency(item.amount)}
                        </span>
                      </div>

                      {item.isSplit && !isOpen && item.splits.length > 0 && (
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          {item.splits
                            .map((s) => `${s.name}${s.oabNumber ? ` (${s.oabNumber})` : ''}: ${s.percentage}%`)
                            .join(' · ')}{' '}
                          · <span className="font-medium text-slate-800">Sua parte: {breakdown.lawyerPct}% ({formatCurrency(breakdown.lawyerAmount)})</span>
                        </p>
                      )}

                      {isOpen && (
                        <div className="pt-1">
                          <SplitEditor
                            amount={item.amount}
                            isSplit={item.isSplit}
                            splits={item.splits}
                            colleagues={colleagues}
                            onChange={(nextSplit, nextList) =>
                              setCustomSplits((prev) => ({
                                ...prev,
                                [k]: { isSplit: nextSplit, splits: nextList },
                              }))
                            }
                            onOpenColleaguesModal={onOpenColleaguesModal}
                            checkboxLabel="Ratear esta parcela"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 pt-4 border-t border-slate-200 flex items-center justify-between text-sm">
                <span className="font-medium text-slate-600">Total programado</span>
                <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  {formatCurrency(previewTotal)}
                </span>
              </div>
            </>
          )}
        </aside>
      </div>
    </form>
  );
}
